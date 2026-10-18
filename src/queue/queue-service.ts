import { inject, injectable } from 'inversify';
import PgBoss from 'pg-boss';
import type { Startable } from '../app/app.models.ts';
import type { AppConfig, QueueDefinition } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import { RetryPolicy } from '../retry/retry-policy.ts';
import type { JobHandler, ProblemJob, QueueStateCount } from './queue.models.ts';

/** Thin OOP wrapper around pg-boss (Postgres): the ingest and notify queues. */
@injectable()
export class QueueService implements Startable {
  private static readonly MAX_ERROR_CHARS = 2_000;

  private boss: PgBoss | null = null;
  private readonly workerIds: string[] = [];
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'pg-boss' });
  }

  /** Postgres may still be booting (docker, Caprover) - the whole bootstrap is retried. */
  public async start(): Promise<void> {
    const retry = new RetryPolicy({ attempts: this.config.startup.retryAttempts, delayMs: this.config.startup.retryDelayMs });
    this.boss = await retry.execute(
      () => this.boot(),
      (err, attempt) => this.logger.warn('pg-boss bootstrap failed, retrying', { attempt, err }),
    );
  }

  public async stop(): Promise<void> {
    await this.stopWorkers();
    // graceful: waits (up to the timeout) for jobs that are running right now
    await this.boss?.stop({ graceful: true, timeout: this.config.startup.shutdownTimeoutMs });
    this.boss = null;
  }

  /**
   * Enqueue a job. With an `id` the insert is idempotent: pg-boss ignores a second job with the same
   * id (ON CONFLICT DO NOTHING) and returns null.
   */
  public async send<T extends object>(queue: QueueDefinition, data: T, id?: string): Promise<string | null> {
    return this.requireBoss().send(queue.name, data, id ? { id } : {});
  }

  /** `concurrency` pollers with batchSize 1 => exactly that many jobs of this queue in flight. */
  public async work<T extends object>(queue: QueueDefinition, handler: JobHandler<T>): Promise<void> {
    const boss = this.requireBoss();
    for (let i = 0; i < queue.concurrency; i++) {
      const id = await boss.work<T>(
        queue.name,
        { batchSize: 1, pollingIntervalSeconds: this.config.queue.pollingIntervalSec, includeMetadata: true },
        async ([job]) =>
          job ? handler({ id: job.id, data: job.data, retryCount: job.retryCount, retryLimit: job.retryLimit }) : undefined,
      );
      this.workerIds.push(id);
    }
  }

  public async stopWorkers(): Promise<void> {
    const boss = this.boss;
    if (!boss) return;
    await Promise.all(this.workerIds.map((id) => boss.offWork({ id }).catch(() => {})));
    this.workerIds.length = 0;
  }

  public async ping(): Promise<boolean> {
    try {
      await this.requireBoss().getDb().executeSql('SELECT 1', []);
      return true;
    } catch {
      return false;
    }
  }

  /** Jobs per queue and state (only jobs not yet archived). */
  public async stateCounts(): Promise<QueueStateCount[]> {
    const { rows } = await this.requireBoss()
      .getDb()
      .executeSql(`SELECT name, state, count(*)::int AS count FROM ${this.schema}.job GROUP BY name, state ORDER BY name, state`, []);
    return rows.map((r: { name: string; state: string; count: number }) => ({ queue: r.name, state: r.state, count: r.count }));
  }

  /** Jobs that are retrying or failed for good (including archived failures), newest first. */
  public async problemJobs(limit: number): Promise<ProblemJob[]> {
    const columns = 'id, name, state, retry_count, created_on, completed_on, output';
    const { rows } = await this.requireBoss()
      .getDb()
      .executeSql(
        `SELECT * FROM (
           SELECT ${columns} FROM ${this.schema}.job WHERE state IN ('retry', 'failed')
           UNION ALL
           SELECT ${columns} FROM ${this.schema}.archive WHERE state = 'failed'
         ) j ORDER BY created_on DESC LIMIT $1`,
        [limit],
      );
    return rows.map(
      (r: { id: string; name: string; state: string; retry_count: number; created_on: Date; completed_on: Date | null; output: unknown }) => ({
        id: r.id,
        queue: r.name,
        state: r.state,
        retryCount: r.retry_count,
        createdOn: r.created_on,
        completedOn: r.completed_on,
        error: QueueService.errorText(r.output),
      }),
    );
  }

  private get schema(): string {
    // validated as a plain SQL identifier by the config schema, so it is safe to interpolate
    return this.config.queue.schema;
  }

  private async boot(): Promise<PgBoss> {
    const boss = new PgBoss({
      connectionString: this.config.queue.databaseUrl,
      schema: this.config.queue.schema,
      deleteAfterDays: this.config.queue.archiveDays,
    });
    boss.on('error', (err) => this.logger.error('pg-boss error', { err }));
    try {
      await boss.start();
      for (const queue of [this.config.queue.ingest, this.config.queue.notify]) await this.ensureQueue(boss, queue);
      return boss;
    } catch (err) {
      await boss.stop({ graceful: false }).catch(() => {});
      throw err;
    }
  }

  private async ensureQueue(boss: PgBoss, q: QueueDefinition): Promise<void> {
    // Retries with backoff + an expiration that fails (and so retries) jobs whose worker hung or died.
    const options = {
      name: q.name,
      retryLimit: q.retryLimit,
      retryDelay: q.retryDelaySec,
      retryBackoff: q.retryBackoff,
      expireInSeconds: q.expireInSeconds,
    };
    if (await boss.getQueue(q.name)) await boss.updateQueue(q.name, options);
    else await boss.createQueue(q.name, options);
    this.logger.info('queue ready', { ...options, concurrency: q.concurrency });
  }

  private requireBoss(): PgBoss {
    if (!this.boss) throw new Error('QueueService not started');
    return this.boss;
  }

  private static errorText(output: unknown): string {
    if (output === null || output === undefined) return '';
    const o = output as { message?: unknown; stack?: unknown };
    const text = typeof o.stack === 'string' ? o.stack : typeof o.message === 'string' ? o.message : JSON.stringify(output);
    return text.slice(0, QueueService.MAX_ERROR_CHARS);
  }
}
