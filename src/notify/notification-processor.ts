import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.ts';
import type { EventRepository } from '../issues/event-repository.ts';
import type { IssueRepository } from '../issues/issue-repository.ts';
import type { Logger } from '../logging/logger.ts';
import type { ProjectRepository } from '../projects/project-repository.ts';
import type { NotifyJobData, QueueJob } from '../queue/queue.models.ts';
import type { IssueMailComposer } from './issue-mail.composer.ts';
import type { Mailer } from './mailer.ts';
import type { NotifyOutcome } from './notify.models.ts';

/**
 * Worker of the notify queue: e-mails the project's notifyEmails about a new issue, then marks the
 * issue as notified. Only an issue still `pending` is mailed, so a retried job does not mail again
 * once the outcome is recorded. (If the process dies between "SMTP accepted" and "recorded", the
 * retry mails once more - at-least-once delivery is preferred over losing the alert.)
 */
@injectable()
export class NotificationProcessor {
  private readonly logger: Logger;

  public constructor(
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
    const { issueId } = job.data;
    const issue = await this.issues.get(issueId);
    // the ingest job creates the issue before it queues this job
    if (!issue) throw new Error(`issue ${issueId} not found`);
    if (issue.notification.status !== 'pending') {
      return { issueId, result: 'already-done', recipients: issue.notification.recipients, messageId: issue.notification.messageId };
    }

    const project = await this.projects.get(issue.projectSlug);
    const recipients = project?.notifyEmails ?? [];
    if (!project || recipients.length === 0) {
      const reason = project ? 'project has no notifyEmails' : 'project not found';
      await this.issues.completeNotification(issueId, { status: 'skipped', at: new Date().toISOString(), recipients: [], messageId: null, reason });
      this.logger.info('notification skipped', { issueId, project: issue.projectSlug, reason });
      return { issueId, result: 'skipped', recipients: [], messageId: null };
    }

    const firstEvent = await this.events.get(issue.firstEventId);
    const sent = await this.mailer.send(this.composer.compose(project, issue, firstEvent, recipients));
    await this.issues.completeNotification(issueId, {
      status: 'sent',
      at: new Date().toISOString(),
      recipients: sent.accepted,
      messageId: sent.messageId,
      reason: sent.rejected.length > 0 ? `rejected: ${sent.rejected.join(', ')}` : null,
    });
    this.logger.info('notification sent', {
      issueId,
      project: project.slug,
      accepted: sent.accepted,
      rejected: sent.rejected,
      attempt: job.retryCount + 1,
    });
    return { issueId, result: 'sent', recipients: sent.accepted, messageId: sent.messageId };
  }
}
