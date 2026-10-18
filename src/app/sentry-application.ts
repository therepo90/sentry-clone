import { inject, injectable } from 'inversify';
import type { ApiServer } from '../api/api-server.ts';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import type { Mailer } from '../notify/mailer.ts';
import type { QueueWorkers } from '../notify/queue-workers.ts';
import type { QueueService } from '../queue/queue-service.ts';
import type { CouchClient } from '../storage/couch-client.ts';
import { SentryDesign } from '../storage/sentry-design.ts';
import type { RunnableApplication } from './app.models.ts';
import { ProcessLifecycle } from './process-lifecycle.ts';

/**
 * The single application process. Starts, in order: CouchDB (db + views), the mailer, pg-boss,
 * the HTTP API and the queue workers; stops in reverse order (workers first, pg-boss waits for
 * running jobs, mailer last).
 */
@injectable()
export class SentryApplication implements RunnableApplication {
  private readonly lifecycle: ProcessLifecycle;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.Logger) private readonly logger: Logger,
    @inject(TYPES.CouchClient) private readonly couch: CouchClient,
    @inject(TYPES.Mailer) private readonly mailer: Mailer,
    @inject(TYPES.QueueService) private readonly queue: QueueService,
    @inject(TYPES.ApiServer) private readonly api: ApiServer,
    @inject(TYPES.QueueWorkers) private readonly workers: QueueWorkers,
  ) {
    this.lifecycle = new ProcessLifecycle(config, logger);
  }

  public async run(): Promise<void> {
    const { config } = this;
    this.logger.info('starting sentry-clone', {
      port: config.api.port,
      publicUrl: config.api.publicUrl,
      postgres: config.queue.databaseUrl.replace(/\/\/([^:@/]+):[^@/]*@/, '//$1:***@'),
      couchdb: config.couch.url,
      smtp: `${config.mail.host}:${config.mail.port}`,
    });
    await this.lifecycle.start([
      { start: () => this.lifecycle.retrying('couchdb init', () => this.couch.init([SentryDesign.doc()])), stop: async () => {} },
      this.mailer,
      this.queue,
      this.api,
      this.workers,
    ]);
  }
}
