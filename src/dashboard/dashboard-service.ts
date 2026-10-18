import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { EventRepository } from '../issues/event-repository.ts';
import { IssueRepository } from '../issues/issue-repository.ts';
import type { ProjectRepository } from '../projects/project-repository.ts';
import type { QueueService } from '../queue/queue-service.ts';
import type { CouchClient } from '../storage/couch-client.ts';
import type { IssuePageData, OverviewData, PageContext, ProjectPageData, QueuePageData } from './dashboard.models.ts';

/** Collects what the dashboard pages show. */
@injectable()
export class DashboardService {
  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.ProjectRepository) private readonly projects: ProjectRepository,
    @inject(TYPES.IssueRepository) private readonly issues: IssueRepository,
    @inject(TYPES.EventRepository) private readonly events: EventRepository,
    @inject(TYPES.QueueService) private readonly queueService: QueueService,
    @inject(TYPES.CouchClient) private readonly couch: CouchClient,
  ) {}

  public async overview(): Promise<OverviewData> {
    const [projects, totals] = await Promise.all([this.projects.list(), this.issues.totalsByProject()]);
    const rows = projects.map((project) => ({
      project,
      totals: totals.get(project.slug) ?? { issues: 0, events: 0, lastSeen: null },
    }));
    rows.sort((a, b) => (b.totals.lastSeen ?? '').localeCompare(a.totals.lastSeen ?? '') || a.project.slug.localeCompare(b.project.slug));
    return { ctx: this.ctx(), projects: rows };
  }

  public async project(slug: string): Promise<ProjectPageData | null> {
    const project = await this.projects.get(slug);
    if (!project) return null;
    const all = await this.issues.listForProject(slug);
    const pageSize = this.config.dashboard.pageSize;
    return { ctx: this.ctx(), project, issues: all.slice(0, pageSize), totalIssues: all.length, pageSize };
  }

  public async issue(issueId: string): Promise<IssuePageData | null> {
    const issue = await this.issues.get(issueId);
    if (!issue) return null;
    const [project, stats, events] = await Promise.all([
      this.projects.get(issue.projectSlug),
      this.issues.stats(issue.projectSlug, issue.issueId),
      this.events.latestForIssue(issue.issueId, this.config.dashboard.eventsPerIssue),
    ]);
    return { ctx: this.ctx(), project, issue, stats, events, couchDocUrl: this.couch.fauxtonDocUrl(IssueRepository.docId(issue.issueId)) };
  }

  public async queue(): Promise<QueuePageData> {
    const [counts, problems] = await Promise.all([
      this.queueService.stateCounts(),
      this.queueService.problemJobs(this.config.dashboard.pageSize),
    ]);
    return { ctx: this.ctx(), counts, problems, queues: [this.config.queue.ingest.name, this.config.queue.notify.name] };
  }

  private ctx(): PageContext {
    return {
      generatedAt: new Date(),
      refreshSec: this.config.dashboard.refreshSec,
      couchUrl: this.couch.fauxtonDbUrl(),
      mailUiUrl: this.config.mail.uiUrl,
      publicUrl: this.config.api.publicUrl,
    };
  }
}
