import { inject, injectable } from 'inversify';
import type { Startable } from '../app/app.models.ts';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { IngestProcessor } from '../ingest/ingest-processor.ts';
import type { Logger } from '../logging/logger.ts';
import type { QueueService } from '../queue/queue-service.ts';
import type { IngestJobData, NotifyJobData } from '../queue/queue.models.ts';
import type { NotificationProcessor } from './notification-processor.ts';

/** Attaches the processors to their queues. A handler that throws makes pg-boss retry the job (with backoff). */
@injectable()
export class QueueWorkers implements Startable {
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.QueueService) private readonly queue: QueueService,
    @inject(TYPES.IngestProcessor) private readonly ingest: IngestProcessor,
    @inject(TYPES.NotificationProcessor) private readonly notify: NotificationProcessor,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'workers' });
  }

  public async start(): Promise<void> {
    const { ingest, notify } = this.config.queue;
    await this.queue.work<IngestJobData>(ingest, (job) => this.run(ingest.name, job.id, job.retryCount, job.retryLimit, () => this.ingest.handle(job)));
    await this.queue.work<NotifyJobData>(notify, (job) => this.run(notify.name, job.id, job.retryCount, job.retryLimit, () => this.notify.handle(job)));
    this.logger.info('workers started', { [ingest.name]: ingest.concurrency, [notify.name]: notify.concurrency });
  }

  public async stop(): Promise<void> {
    await this.queue.stopWorkers();
  }

  /** Logs failures (with "will retry" / "gave up") and rethrows so pg-boss records and retries them. */
  private async run<T>(queue: string, jobId: string, retryCount: number, retryLimit: number, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      const willRetry = retryCount < retryLimit;
      this.logger[willRetry ? 'warn' : 'error'](willRetry ? 'job failed, will retry' : 'job failed for good', {
        queue,
        jobId,
        attempt: retryCount + 1,
        maxAttempts: retryLimit + 1,
        err,
      });
      throw err;
    }
  }
}
