import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.ts';
import type { CouchClient } from '../storage/couch-client.ts';
import type { StatsValue } from '../storage/couch.models.ts';
import { LightyDesign } from '../storage/lighty-design.ts';
import type {
  DeliveryOutcome,
  EnsuredIssue,
  Fingerprint,
  IssueDoc,
  IssueNotification,
  IssueStatus,
  NotificationStatus,
  IssueStats,
  IssueSummary,
  ProjectTotals,
  ReportedEvent,
} from './issues.models.ts';

/** Issues in CouchDB (`issue:<issueId>`) plus their statistics from the events view. */
@injectable()
export class IssueRepository {
  public static readonly PREFIX = 'issue:';

  public constructor(@inject(TYPES.CouchClient) private readonly couch: CouchClient) {}

  public static docId(issueId: string): string {
    return `${IssueRepository.PREFIX}${issueId}`;
  }

  /** Create the issue on its first event (create-only, safe under concurrency and retries) or load it. */
  public async ensure(projectSlug: string, fp: Fingerprint, event: ReportedEvent, receivedAt: string): Promise<EnsuredIssue> {
    const doc: IssueDoc = {
      _id: IssueRepository.docId(fp.issueId),
      type: 'issue',
      issueId: fp.issueId,
      projectSlug,
      app: event.app ?? '',
      title: fp.title,
      culprit: fp.culprit,
      level: event.level,
      fingerprint: fp.parts,
      firstEventId: event.eventId,
      createdAt: receivedAt,
      notification: { status: 'pending', at: null, deliveredTo: [], rejected: [], reason: null, round: 0 },
      status: 'unresolved',
      resolvedAt: null,
      regressions: 0,
    };
    if ((await this.couch.create(doc)) === 'created') return { issue: doc, created: true };
    const existing = await this.get(fp.issueId);
    if (!existing) throw new Error(`issue ${fp.issueId} reported as existing but cannot be read`);
    return { issue: existing, created: false };
  }

  public async get(issueId: string): Promise<IssueDoc | null> {
    const doc = await this.couch.get<IssueDoc>(IssueRepository.docId(issueId));
    return doc && doc.type === 'issue' ? doc : null;
  }

  /** Record one recipient's outcome while the notification is pending. Returns the stored notification. */
  public async recordDelivery(
    issueId: string,
    round: number,
    email: string,
    outcome: DeliveryOutcome,
    reason: string | null,
  ): Promise<IssueNotification | null> {
    const doc = await this.couch.update<IssueDoc>(IssueRepository.docId(issueId), (current) => {
      const n = IssueRepository.notificationOf(current);
      if (n.round !== round || n.status !== 'pending' || n.deliveredTo.includes(email) || n.rejected.includes(email)) return null;
      const next: IssueNotification =
        outcome === 'delivered'
          ? { ...n, deliveredTo: [...n.deliveredTo, email] }
          : { ...n, rejected: [...n.rejected, email], reason: [n.reason, `${email}: ${reason ?? 'rejected'}`].filter(Boolean).join('; ') };
      return { ...current, notification: next };
    });
    return doc ? IssueRepository.notificationOf(doc) : null;
  }

  /** Close the notification (only while pending). Returns false if it was not pending any more. */
  public async finishNotification(
    issueId: string,
    round: number,
    status: Exclude<NotificationStatus, 'pending'>,
    reason: string | null,
  ): Promise<boolean> {
    let changed = false;
    await this.couch.update<IssueDoc>(IssueRepository.docId(issueId), (current) => {
      const n = IssueRepository.notificationOf(current);
      if (n.round !== round || n.status !== 'pending') return null;
      changed = true;
      return { ...current, notification: { ...n, status, at: new Date().toISOString(), reason: reason ?? n.reason } };
    });
    return changed;
  }

  /** Tolerates documents written before deliveredTo/rejected/round existed. */
  public static notificationOf(issue: IssueDoc): IssueNotification {
    const n = issue.notification;
    return {
      status: n.status,
      at: n.at ?? null,
      deliveredTo: n.deliveredTo ?? [],
      rejected: n.rejected ?? [],
      reason: n.reason ?? null,
      round: n.round ?? 0,
    };
  }

  public static statusOf(issue: IssueDoc): IssueStatus {
    return issue.status ?? 'unresolved';
  }

  /**
   * Mark as resolved (done) or unresolved again by hand. No e-mail either way. Returns null if the issue is gone.
   * Resolving starts the counter from zero; reopening by hand takes that back.
   */
  public async setStatus(issueId: string, status: IssueStatus): Promise<IssueDoc | null> {
    return this.couch.update<IssueDoc>(IssueRepository.docId(issueId), (current) => {
      if (IssueRepository.statusOf(current) === status) return null;
      const resolvedAt = status === 'resolved' ? new Date().toISOString() : null;
      return { ...current, status, resolvedAt, countedFrom: resolvedAt };
    });
  }

  /**
   * An event received after the issue was resolved reopens it and starts a new notification round (the error came
   * back, so people hear about it once more). Events received before the resolve - e.g. still in the queue - do not.
   * Idempotent: a retried job finds the issue already reopened. Returns the issue as stored.
   */
  public async reopenIfResolvedBefore(issueId: string, receivedAt: string): Promise<IssueDoc | null> {
    return this.couch.update<IssueDoc>(IssueRepository.docId(issueId), (current) => {
      if (IssueRepository.statusOf(current) !== 'resolved' || !current.resolvedAt || receivedAt <= current.resolvedAt) return null;
      const n = IssueRepository.notificationOf(current);
      return {
        ...current,
        status: 'unresolved',
        resolvedAt: null,
        countedFrom: current.resolvedAt,
        regressions: (current.regressions ?? 0) + 1,
        notification: { status: 'pending', at: null, deliveredTo: [], rejected: [], reason: null, round: n.round + 1 },
      };
    });
  }

  /** Delete every issue of a project. Before its events: the ids of the issues come from them, so a failed call can be repeated. */
  public async deleteForProject(projectSlug: string): Promise<number> {
    const [seen, open] = await Promise.all([
      this.couch.view<[string, string], StatsValue>(LightyDesign.NAME, LightyDesign.ISSUE_STATS, {
        startkey: [projectSlug],
        endkey: [projectSlug, {}],
        group_level: 2,
      }),
      // also an issue whose event was not stored
      this.couch.view<string, null>(LightyDesign.NAME, LightyDesign.ISSUE_COUNTS, { key: projectSlug, reduce: false }),
    ]);
    const ids = new Set([...seen.rows.map((row) => IssueRepository.docId(row.key[1])), ...open.rows.flatMap((row) => (row.id ? [row.id] : []))]);
    return this.couch.deleteMany([...ids]);
  }

  /** Delete one issue; its events are deleted before it (EventRepository.deleteForIssue). False when it is gone already. */
  public async delete(issueId: string): Promise<boolean> {
    return (await this.couch.deleteMany([IssueRepository.docId(issueId)])) > 0;
  }

  /** All issues of a project (null = of every project) with their statistics, most recently seen first. */
  public async listForProject(projectSlug: string | null): Promise<IssueSummary[]> {
    const res = await this.couch.view<[string, string], StatsValue>(LightyDesign.NAME, LightyDesign.ISSUE_STATS, {
      ...IssueRepository.rangeOf(projectSlug),
      group_level: 2,
    });
    const docs = await this.couch.getMany<IssueDoc>(res.rows.map((row) => IssueRepository.docId(row.key[1])));
    const summaries: IssueSummary[] = [];
    res.rows.forEach((row, i) => {
      const issue = docs[i];
      if (issue && issue.type === 'issue') summaries.push({ issue, stats: IssueRepository.toStats(row.value) });
    });
    await Promise.all(summaries.map(async (s) => (s.stats.count = await this.countSinceResolved(s.issue, s.stats))));
    return summaries.sort((a, b) => b.stats.lastSeen.localeCompare(a.stats.lastSeen));
  }

  public async stats(issue: IssueDoc): Promise<IssueStats | null> {
    const value = await this.statsSince(issue);
    if (!value) return null;
    const stats = IssueRepository.toStats(value);
    return { ...stats, count: await this.countSinceResolved(issue, stats) };
  }

  /** Events received after the issue was last resolved; all of them when it never was. */
  private async countSinceResolved(issue: IssueDoc, all: IssueStats): Promise<number> {
    const from = issue.countedFrom ?? issue.resolvedAt; // issues resolved before countedFrom existed have only resolvedAt
    if (!from) return all.count;
    if (all.lastSeen <= from) return 0;
    return (await this.statsSince(issue, Date.parse(from) + 1))?.count ?? 0;
  }

  private async statsSince(issue: IssueDoc, fromMs = 0): Promise<StatsValue | null> {
    const res = await this.couch.view<[string, string], StatsValue>(LightyDesign.NAME, LightyDesign.ISSUE_STATS, {
      startkey: [issue.projectSlug, issue.issueId, fromMs],
      endkey: [issue.projectSlug, issue.issueId, {}],
      group_level: 2,
    });
    return res.rows[0]?.value ?? null;
  }

  /** Issues, events and last event time per project slug. */
  public async totalsByProject(): Promise<Map<string, ProjectTotals>> {
    const [issues, events] = await Promise.all([
      this.couch.view<string, number>(LightyDesign.NAME, LightyDesign.ISSUE_COUNTS, { group: true }),
      this.couch.view<[string], StatsValue>(LightyDesign.NAME, LightyDesign.ISSUE_STATS, { group_level: 1 }),
    ]);
    const totals = new Map<string, ProjectTotals>();
    const entry = (slug: string): ProjectTotals => {
      let t = totals.get(slug);
      if (!t) totals.set(slug, (t = { issues: 0, events: 0, lastSeen: null }));
      return t;
    };
    for (const row of issues.rows) entry(row.key).issues = row.value;
    for (const row of events.rows) {
      const t = entry(row.key[0]);
      t.events = row.value.count;
      t.lastSeen = new Date(row.value.max).toISOString();
    }
    return totals;
  }

  /** Events per UTC day for the last `days` days (oldest first) of every issue of a project (null = of every project). */
  public async dailyByIssue(projectSlug: string | null, days: number): Promise<Map<string, number[]>> {
    const first = IssueRepository.today() - days + 1;
    const res = await this.couch.view<[string, string, number], number>(LightyDesign.NAME, LightyDesign.ISSUE_DAYS, {
      ...IssueRepository.rangeOf(projectSlug),
      group_level: 3,
    });
    const out = new Map<string, number[]>();
    for (const row of res.rows) {
      const [, issueId, day] = row.key;
      if (day < first) continue;
      let series = out.get(issueId);
      if (!series) out.set(issueId, (series = new Array<number>(days).fill(0)));
      series[day - first] = row.value;
    }
    return out;
  }

  /** Events per UTC day for the last `days` days (oldest first) of one issue. */
  public async dailyForIssue(projectSlug: string, issueId: string, days: number): Promise<number[]> {
    const first = IssueRepository.today() - days + 1;
    const res = await this.couch.view<[string, string, number], number>(LightyDesign.NAME, LightyDesign.ISSUE_DAYS, {
      startkey: [projectSlug, issueId, first],
      endkey: [projectSlug, issueId, {}],
      group_level: 3,
    });
    const series = new Array<number>(days).fill(0);
    for (const row of res.rows) if (row.key[2] >= first) series[row.key[2] - first] = row.value;
    return series;
  }

  /** Events per UTC day for the last `days` days (oldest first) per project slug. */
  public async dailyByProject(days: number): Promise<Map<string, number[]>> {
    const first = IssueRepository.today() - days + 1;
    const res = await this.couch.view<[string, number], number>(LightyDesign.NAME, LightyDesign.PROJECT_DAYS, { group_level: 2 });
    const out = new Map<string, number[]>();
    for (const row of res.rows) {
      const [slug, day] = row.key;
      if (day < first) continue;
      let series = out.get(slug);
      if (!series) out.set(slug, (series = new Array<number>(days).fill(0)));
      series[day - first] = row.value;
    }
    return out;
  }

  /** Days since 1970-01-01 (UTC), the bucket used by the *_days views. */
  public static today(): number {
    return Math.floor(Date.now() / 86_400_000);
  }

  /** View keys that start with the project; everything for null. */
  private static rangeOf(projectSlug: string | null): { startkey?: unknown; endkey?: unknown } {
    return projectSlug === null ? {} : { startkey: [projectSlug], endkey: [projectSlug, {}] };
  }

  private static toStats(v: StatsValue): IssueStats {
    return { count: v.count, firstSeen: new Date(v.min).toISOString(), lastSeen: new Date(v.max).toISOString() };
  }
}
