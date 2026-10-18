import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { EventRepository } from '../issues/event-repository.ts';
import { IssueRepository } from '../issues/issue-repository.ts';
import type { Logger } from '../logging/logger.ts';
import type { ProjectRepository } from '../projects/project-repository.ts';
import type { NotifyJobData, QueueJob } from '../queue/queue.models.ts';
import type { IssueMailComposer } from './issue-mail.composer.ts';
import { MailRejectedError } from './mail-rejected.error.ts';
import type { Mailer, NotifyOutcome } from './notify.models.ts';

/** Thrown when an attempt runs out of its time budget; the retry continues with the remaining recipients. */
export class NotifyBudgetExceeded extends Error {
  public constructor(remaining: number) {
    super(`time budget of this attempt used up, ${remaining} recipient(s) left for the retry`);
    this.name = 'NotifyBudgetExceeded';
  }
}

/**
 * Worker of the notify queue: e-mails each of the project's notifyEmails about a new issue, one recipient
 * at a time, recording every delivery on the issue. A retried job therefore skips recipients that already
 * got the mail; once all are handled the notification is closed and never sent again.
 * At-least-once per recipient: a crash between "accepted by the mail service" and "recorded" re-sends to
 * that one recipient.
 */
@injectable()
export class NotificationProcessor {
  /** Part of NOTIFY_EXPIRE_SEC an attempt may use, so it never overlaps with pg-boss declaring it dead. */
  public static readonly BUDGET_SHARE = 0.8;
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.IssueRepository) private readonly issues: IssueRepository,
    @inject(TYPES.EventRepository) private readonly events: EventRepository,
    @inject(TYPES.ProjectRepository) private readonly projects: ProjectRepository,
    @inject(TYPES.IssueMailComposer) private readonly composer: IssueMailComposer,
    @inject(TYPES.Mailer) private readonly mailer: Mailer,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'notify' });
  }

  public async handle(job: QueueJob<NotifyJobData>): Promise<NotifyOutcome> {
    const started = Date.now();
    const { issueId } = job.data;
    const issue = await this.issues.get(issueId);
    // the ingest job creates the issue before it queues this job
    if (!issue) throw new Error(`issue ${issueId} not found`);
    let n = IssueRepository.notificationOf(issue);
    if (n.status !== 'pending') return { issueId, result: 'already-done', deliveredTo: n.deliveredTo, rejected: n.rejected };

    const project = await this.projects.get(issue.projectSlug);
    const recipients = project?.notifyEmails ?? [];
    if (!project || recipients.length === 0) {
      const reason = project ? 'project has no notifyEmails' : 'project not found';
      await this.issues.finishNotification(issueId, 'skipped', reason);
      this.logger.info('notification skipped', { issueId, project: issue.projectSlug, reason });
      return { issueId, result: 'skipped', deliveredTo: [], rejected: [] };
    }

    const content = this.composer.compose(project, issue, await this.events.get(issue.firstEventId));
    const budgetMs = this.config.queue.notify.expireInSeconds * 1000 * NotificationProcessor.BUDGET_SHARE;
    const perRecipientMs = this.mailer.maxSendMs + 2 * this.config.couch.timeoutMs;
    const todo = () => recipients.filter((r) => !n.deliveredTo.includes(r) && !n.rejected.includes(r));

    for (const to of todo()) {
      if (Date.now() - started + perRecipientMs > budgetMs) throw new NotifyBudgetExceeded(todo().length);
      let recorded;
      try {
        const sent = await this.mailer.send({ ...content, to });
        recorded = await this.issues.recordDelivery(issueId, to, 'delivered', null);
        this.logger.info('mail delivered', { issueId, to, transport: this.mailer.transport, messageId: sent.messageId });
      } catch (err) {
        if (!(err instanceof MailRejectedError)) throw err; // temporary: pg-boss retries, delivered ones are kept
        recorded = await this.issues.recordDelivery(issueId, to, 'rejected', err.message);
        this.logger.warn('mail rejected for good', { issueId, to, transport: this.mailer.transport, err });
      }
      if (!recorded) throw new Error(`issue ${issueId} disappeared while notifying`);
      n = recorded;
      if (n.status !== 'pending') return { issueId, result: 'already-done', deliveredTo: n.deliveredTo, rejected: n.rejected };
    }

    const result = n.deliveredTo.length > 0 ? 'sent' : 'failed';
    await this.issues.finishNotification(issueId, result, n.deliveredTo.length > 0 ? n.reason : 'every recipient was rejected');
    this.logger.info('notification finished', { issueId, project: project.slug, result, deliveredTo: n.deliveredTo, rejected: n.rejected, attempt: job.retryCount + 1 });
    return { issueId, result, deliveredTo: n.deliveredTo, rejected: n.rejected };
  }
}
