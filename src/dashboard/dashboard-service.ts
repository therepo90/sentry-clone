import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { EventRepository } from '../issues/event-repository.ts';
import { IssueRepository } from '../issues/issue-repository.ts';
import type { EventDoc, EventLevel, IssueDoc, IssueStatus, IssueSummary } from '../issues/issues.models.ts';
import type { ProjectRepository } from '../projects/project-repository.ts';
import type { ProjectService } from '../projects/project-service.ts';
import type { QueueService } from '../queue/queue-service.ts';
import type { CouchClient } from '../storage/couch-client.ts';
import { BULK_LIMIT } from './dashboard.models.ts';
import type {
  BulkAction,
  BulkRequest,
  BulkResult,
  EventView,
  IssuePageData,
  IssueQuery,
  IssueView,
  OverviewData,
  ProjectPageData,
  QueuePageData,
  SessionData,
  TagSummary,
} from './dashboard.models.ts';
import type { StackParser } from './stack-parser.ts';

/** Collects what the app's pages show (JSON for /app/api/*). */
@injectable()
export class DashboardService {
  /** Days in the event charts. */
  public static readonly CHART_DAYS = 14;
  private static readonly TAG_VALUES = 5;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.ProjectRepository) private readonly projects: ProjectRepository,
    @inject(TYPES.IssueRepository) private readonly issues: IssueRepository,
    @inject(TYPES.EventRepository) private readonly events: EventRepository,
    @inject(TYPES.QueueService) private readonly queueService: QueueService,
    @inject(TYPES.CouchClient) private readonly couch: CouchClient,
    @inject(TYPES.StackParser) private readonly stacks: StackParser,
    @inject(TYPES.ProjectService) private readonly projectViews: ProjectService,
  ) {}

  public async session(): Promise<SessionData> {
    const [projects, totals] = await Promise.all([this.projects.list(), this.issues.totalsByProject()]);
    return {
      loginRequired: this.config.dashboard.loginRequired,
      user: this.config.dashboard.loginRequired ? this.config.dashboard.user : '',
      generatedAt: new Date().toISOString(),
      refreshSec: this.config.dashboard.refreshSec,
      couchUrl: this.couch.fauxtonDbUrl(),
      mailUiUrl: this.config.mail.uiUrl,
      publicUrl: this.config.api.publicUrl,
      nav: projects.map((p) => ({ slug: p.slug, name: p.name, issues: totals.get(p.slug)?.issues ?? 0 })),
      chartDays: DashboardService.CHART_DAYS,
      firstDay: IssueRepository.today() - DashboardService.CHART_DAYS + 1,
    };
  }

  public async overview(): Promise<OverviewData> {
    const [projects, totals, daily] = await Promise.all([
      this.projects.list(),
      this.issues.totalsByProject(),
      this.issues.dailyByProject(DashboardService.CHART_DAYS),
    ]);
    const cards = projects.map((project) => ({
      project: this.projectViews.view(project),
      totals: totals.get(project.slug) ?? { issues: 0, events: 0, lastSeen: null },
      daily: daily.get(project.slug) ?? DashboardService.zeros(),
    }));
    cards.sort((a, b) => (b.totals.lastSeen ?? '').localeCompare(a.totals.lastSeen ?? '') || a.project.slug.localeCompare(b.project.slug));
    return { projects: cards };
  }

  public async project(slug: string, query: IssueQuery): Promise<ProjectPageData | null> {
    const project = await this.projects.get(slug);
    return project ? { ...(await this.issueList(slug, query)), project: this.projectViews.view(project) } : null;
  }

  /** The issues of one project, or of every one (slug null). */
  public async issueList(slug: string | null, query: IssueQuery): Promise<ProjectPageData> {
    const [all, daily] = await Promise.all([this.issues.listForProject(slug), this.issues.dailyByIssue(slug, DashboardService.CHART_DAYS)]);
    const statusCounts: Record<IssueStatus, number> = { unresolved: 0, resolved: 0 };
    for (const s of all) statusCounts[IssueRepository.statusOf(s.issue)] += 1;
    const inStatus = query.status === 'all' ? all : all.filter((s) => IssueRepository.statusOf(s.issue) === query.status);
    const levelCounts: Partial<Record<EventLevel, number>> = {};
    for (const s of inStatus) levelCounts[s.issue.level] = (levelCounts[s.issue.level] ?? 0) + 1;
    const appCounts = new Map<string, number>();
    for (const { issue } of inStatus) if (issue.app) appCounts.set(issue.app, (appCounts.get(issue.app) ?? 0) + 1);

    const q = query.q.toLowerCase();
    const matching = inStatus.filter(
      (s) =>
        (!query.app || s.issue.app === query.app) &&
        (!query.level || s.issue.level === query.level) &&
        (!q || s.issue.title.toLowerCase().includes(q) || s.issue.culprit.toLowerCase().includes(q)),
    );
    matching.sort(DashboardService.comparator(query.sort));
    const size = this.config.dashboard.pageSize;
    const pages = Math.max(1, Math.ceil(matching.length / size));
    const page = Math.min(query.page, pages);
    const rows = matching.slice((page - 1) * size, page * size).map((s) => ({
      issue: DashboardService.issueView(s.issue),
      stats: s.stats,
      daily: daily.get(s.issue.issueId) ?? DashboardService.zeros(),
    }));
    return {
      project: null,
      rows,
      total: all.length,
      matching: matching.length,
      page,
      pages,
      query: { ...query, page },
      levelCounts,
      appCounts: [...appCounts].map(([app, count]) => ({ app, count })).sort((a, b) => b.count - a.count || a.app.localeCompare(b.app)),
      statusCounts,
      matchingIds: matching.slice(0, BULK_LIMIT).map((s) => s.issue.issueId),
    };
  }

  /** Resolve, reopen or delete many issues. Safe to repeat: what is done already is skipped. */
  public async bulk({ action, issueIds }: BulkRequest): Promise<BulkResult> {
    let done = 0;
    for (const issueId of new Set(issueIds)) if (await this.applyTo(issueId, action)) done += 1;
    return { done };
  }

  private async applyTo(issueId: string, action: BulkAction): Promise<boolean> {
    if (action !== 'delete') return (await this.issues.setStatus(issueId, action === 'resolve' ? 'resolved' : 'unresolved')) !== null;
    await this.events.deleteForIssue(issueId); // first: a failed call leaves the issue on the list, so it can be repeated
    return this.issues.delete(issueId);
  }

  public async issue(issueId: string, eventId: string | null): Promise<IssuePageData | null> {
    const issue = await this.issues.get(issueId);
    if (!issue) return null;
    const [project, stats, daily, recent] = await Promise.all([
      this.projects.get(issue.projectSlug),
      this.issues.stats(issue),
      this.issues.dailyForIssue(issue.projectSlug, issue.issueId, DashboardService.CHART_DAYS),
      this.events.latestForIssue(issue.issueId, this.config.dashboard.eventsPerIssue),
    ]);
    let event: EventDoc | null = recent[0] ?? null;
    if (eventId) {
      const chosen = await this.events.get(eventId);
      if (chosen && chosen.issueId === issue.issueId) event = chosen;
    }
    return {
      project: project ? this.projectViews.view(project) : null,
      issue: DashboardService.issueView(issue),
      stats,
      daily,
      event: event ? DashboardService.eventView(event) : null,
      frames: event?.exception?.stacktrace ? this.stacks.parse(event.exception.stacktrace) : [],
      // the list needs no logs (up to ~32 KB each); the shown event has them
      recent: recent.map((e) => ({ ...DashboardService.eventView(e), logs: [] })),
      tags: DashboardService.tagSummary(recent),
      couchDocUrl: this.couch.fauxtonDocUrl(IssueRepository.docId(issue.issueId)),
    };
  }

  public async queue(): Promise<QueuePageData> {
    const [counts, problems] = await Promise.all([
      this.queueService.stateCounts(),
      this.queueService.problemJobs(this.config.dashboard.pageSize),
    ]);
    return {
      queues: [this.config.queue.ingest.name, this.config.queue.notify.name],
      counts,
      problems: problems.map((p) => ({
        ...p,
        createdOn: new Date(p.createdOn).toISOString(),
        completedOn: p.completedOn ? new Date(p.completedOn).toISOString() : null,
      })),
    };
  }

  private static issueView(doc: IssueDoc): IssueView {
    return {
      issueId: doc.issueId,
      projectSlug: doc.projectSlug,
      app: doc.app ?? '',
      title: doc.title,
      culprit: doc.culprit,
      level: doc.level,
      fingerprint: doc.fingerprint,
      firstEventId: doc.firstEventId,
      createdAt: doc.createdAt,
      notification: IssueRepository.notificationOf(doc),
      status: IssueRepository.statusOf(doc),
      resolvedAt: doc.resolvedAt ?? null,
      regressions: doc.regressions ?? 0,
    };
  }

  private static eventView(doc: EventDoc): EventView {
    const { _id, _rev, type, receivedAtMs, ...rest } = doc;
    return { ...rest, app: rest.app ?? '', extra: rest.extra ?? {}, logs: rest.logs ?? [] };
  }

  /** environment, release, server and every tag key with its most frequent values over the sample. */
  private static tagSummary(events: EventDoc[]): TagSummary[] {
    const counts = new Map<string, Map<string, number>>();
    const add = (key: string, value: string) => {
      if (!value) return;
      let m = counts.get(key);
      if (!m) counts.set(key, (m = new Map()));
      m.set(value, (m.get(value) ?? 0) + 1);
    };
    for (const e of events) {
      add('environment', e.environment);
      add('release', e.release);
      add('server', e.serverName);
      if (e.user?.id || e.user?.email) add('user', e.user.email ?? e.user.id ?? '');
      for (const [k, v] of Object.entries(e.tags ?? {})) add(k, v);
    }
    return [...counts.entries()].map(([key, m]) => {
      const values = [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
      return { key, values: values.slice(0, DashboardService.TAG_VALUES), total: values.reduce((n, v) => n + v.count, 0) };
    });
  }

  private static comparator(sort: IssueQuery['sort']): (a: IssueSummary, b: IssueSummary) => number {
    switch (sort) {
      case 'first':
        return (a, b) => b.stats.firstSeen.localeCompare(a.stats.firstSeen);
      case 'events':
        return (a, b) => b.stats.count - a.stats.count || b.stats.lastSeen.localeCompare(a.stats.lastSeen);
      case 'last':
        return (a, b) => b.stats.lastSeen.localeCompare(a.stats.lastSeen);
    }
  }

  private static zeros(): number[] {
    return new Array<number>(DashboardService.CHART_DAYS).fill(0);
  }
}
