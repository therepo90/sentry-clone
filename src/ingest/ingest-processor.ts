import { inject, injectable } from 'inversify';
import { v5 as uuidv5 } from 'uuid';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import { EventRepository } from '../issues/event-repository.ts';
import type { Fingerprinter } from '../issues/fingerprinter.ts';
import type { IssueRepository } from '../issues/issue-repository.ts';
import type { EventDoc } from '../issues/issues.models.ts';
import type { Logger } from '../logging/logger.ts';
import type { QueueService } from '../queue/queue-service.ts';
import type { IngestJobData, NotifyJobData, QueueJob } from '../queue/queue.models.ts';
import type { IngestOutcome } from './ingest.models.ts';

/**
 * Worker of the ingest queue: event -> fingerprint -> issue (created on the first event) -> event doc
 * -> notify job while the issue's e-mail is still pending.
 *
 * Every step is idempotent, so pg-boss may retry the job at any point:
 *  - issue and event are create-only documents with deterministic ids;
 *  - the notify job id is derived from the issue id, so pg-boss keeps at most one per issue;
 *  - an issue whose e-mail was sent (or skipped) never queues another one -> repeats send no e-mail.
 */
@injectable()
export class IngestProcessor {
  /** Namespace for deterministic notify job ids (uuid v5 of the issue id). Never change it. */
  public static readonly NOTIFY_ID_NAMESPACE = '6f1c7b52-3d3e-4f53-9a0e-2b8d1c6a9e47';

  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.Fingerprinter) private readonly fingerprinter: Fingerprinter,
    @inject(TYPES.IssueRepository) private readonly issues: IssueRepository,
    @inject(TYPES.EventRepository) private readonly events: EventRepository,
    @inject(TYPES.QueueService) private readonly queue: QueueService,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'ingest' });
  }

  public static notifyJobId(issueId: string): string {
    return uuidv5(issueId, IngestProcessor.NOTIFY_ID_NAMESPACE);
  }

  public async handle(job: QueueJob<IngestJobData>): Promise<IngestOutcome> {
    const { projectSlug, receivedAt, event } = job.data;
    const fp = this.fingerprinter.compute(projectSlug, event);

    // 1) the issue first, so an event never points to an issue that does not exist
    const { issue, created } = await this.issues.ensure(projectSlug, fp, event, receivedAt);

    // 2) the event; counts and first/last seen are derived from these documents
    const doc: EventDoc = {
      ...event,
      _id: EventRepository.docId(event.eventId),
      type: 'event',
      projectSlug,
      issueId: fp.issueId,
      receivedAt,
      receivedAtMs: Date.parse(receivedAt),
    };
    const eventStored = (await this.events.create(doc)) === 'created';

    // 3) e-mail only for an issue that has not been notified yet
    let notificationQueued = false;
    if (issue.notification.status === 'pending') {
      const data: NotifyJobData = { issueId: fp.issueId };
      notificationQueued = (await this.queue.send(this.config.queue.notify, data, IngestProcessor.notifyJobId(fp.issueId))) !== null;
    }

    const outcome: IngestOutcome = { issueId: fp.issueId, newIssue: created, eventStored, notificationQueued };
    this.logger.info('event processed', {
      project: projectSlug,
      eventId: event.eventId,
      ...outcome,
      attempt: job.retryCount + 1,
    });
    return outcome;
  }
}
