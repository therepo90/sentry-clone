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
import type { MailSettingsService } from './mail-settings.service.ts';
import type { MailerPool } from './mailer-pool.ts';
import type { NotifyOutcome } from './notify.models.ts';

/** Thrown when an attempt runs out of its time budget; the retry continues with the remaining recipients. */
export class NotifyBudgetExceeded extends Error {
  public constructor(remaining: number) {
    super(`time budget of this attempt used up, ${remaining} recipient(s) left for the retry`);
    this.name = 'NotifyBudgetExceeded';
  }
}

/**
 * Worker of the notify queue: e-mails each recipient from Settings > E-mail about a new (or returning) issue, one
 * recipient at a time, recording every delivery on the issue. A retried job therefore skips recipients that already
 * got the mail; once all are handled the round is closed and never sent again. The mail goes out through the
 * project's own mail settings if it has them, else the default (Settings in the app, else .env).
 * At-least-once per recipient: a crash between "accepted by the mail service" and "recorded" re-sends to that one.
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
    @inject(TYPES.MailSettingsService) private readonly mailSettings: MailSettingsService,
    @inject(TYPES.MailerPool) private readonly pool: MailerPool,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'notify' });
  }

  public async handle(job: QueueJob<NotifyJobData>): Promise<NotifyOutcome> {
    const started = Date.now();
    const { issueId } = job.data;
    const round = job.data.round ?? 0;
    const issue = await this.issues.get(issueId);
    // the ingest job creates the issue before it queues this job, so a missing one was deleted with its project
    if (!issue) {
      this.logger.info('notification skipped', { issueId, reason: 'issue deleted' });
      return { issueId, result: 'skipped', deliveredTo: [], rejected: [] };
    }
    let n = IssueRepository.notificationOf(issue);
    if (n.round !== round || n.status !== 'pending') {
      return { issueId, result: 'already-done', deliveredTo: n.deliveredTo, rejected: n.rejected };
    }

    const [project, recipients] = await Promise.all([this.projects.get(issue.projectSlug), this.mailSettings.recipients()]);
    if (!project || recipients.length === 0) {
      const reason = project ? 'no alert recipients in Settings > E-mail' : 'project not found';
      await this.issues.finishNotification(issueId, round, 'skipped', reason);
      this.logger.info('notification skipped', { issueId, project: issue.projectSlug, reason });
      return { issueId, result: 'skipped', deliveredTo: [], rejected: [] };
    }

    const [profile, prefix, firstEvent] = await Promise.all([
      this.mailSettings.profile(),
      this.mailSettings.subjectPrefix(),
      this.events.get(issue.firstEventId),
    ]);
    const mailer = this.pool.get(profile);
    const content = this.composer.compose(project, issue, firstEvent, { prefix, regression: round > 0 });
    const budgetMs = this.config.queue.notify.expireInSeconds * 1000 * NotificationProcessor.BUDGET_SHARE;
    const perRecipientMs = mailer.maxSendMs + 2 * this.config.couch.timeoutMs;
    const todo = () => recipients.filter((r) => !n.deliveredTo.includes(r) && !n.rejected.includes(r));

    for (const to of todo()) {
      if (Date.now() - started + perRecipientMs > budgetMs) throw new NotifyBudgetExceeded(todo().length);
      let recorded;
      try {
        const sent = await mailer.send({ ...content, to });
        recorded = await this.issues.recordDelivery(issueId, round, to, 'delivered', null);
        this.logger.info('mail delivered', { issueId, round, to, transport: mailer.transport, messageId: sent.messageId });
      } catch (err) {
        if (!(err instanceof MailRejectedError)) throw err; // temporary: pg-boss retries, delivered ones are kept
        recorded = await this.issues.recordDelivery(issueId, round, to, 'rejected', err.message);
        this.logger.warn('mail rejected for good', { issueId, round, to, transport: mailer.transport, err });
      }
      if (!recorded) throw new Error(`issue ${issueId} disappeared while notifying`);
      n = recorded;
      if (n.round !== round || n.status !== 'pending') return { issueId, result: 'already-done', deliveredTo: n.deliveredTo, rejected: n.rejected };
    }

    const result = n.deliveredTo.length > 0 ? 'sent' : 'failed';
    await this.issues.finishNotification(issueId, round, result, n.deliveredTo.length > 0 ? n.reason : 'every recipient was rejected');
    this.logger.info('notification finished', {
      issueId,
      round,
      project: project.slug,
      result,
      transport: mailer.transport,
      deliveredTo: n.deliveredTo,
      rejected: n.rejected,
      attempt: job.retryCount + 1,
    });
    return { issueId, result, deliveredTo: n.deliveredTo, rejected: n.rejected };
  }
}
