import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.ts';
import type { CouchClient } from '../storage/couch-client.ts';
import type { StatsValue } from '../storage/couch.models.ts';
import { SentryDesign } from '../storage/sentry-design.ts';
import type {
  EnsuredIssue,
  Fingerprint,
  IssueDoc,
  IssueNotification,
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
      title: fp.title,
      culprit: fp.culprit,
      level: event.level,
      fingerprint: fp.parts,
      firstEventId: event.eventId,
      createdAt: receivedAt,
      notification: { status: 'pending', at: null, recipients: [], messageId: null, reason: null },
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

  /** Record the e-mail outcome, only while the notification is still pending. Returns false if it was not pending. */
  public async completeNotification(issueId: string, notification: IssueNotification): Promise<boolean> {
    let changed = false;
    await this.couch.update<IssueDoc>(IssueRepository.docId(issueId), (current) => {
      if (current.notification.status !== 'pending') return null;
      changed = true;
      return { ...current, notification };
    });
    return changed;
  }

  /** All issues of a project with their statistics, most recently seen first. */
  public async listForProject(projectSlug: string): Promise<IssueSummary[]> {
    const res = await this.couch.view<[string, string], StatsValue>(SentryDesign.NAME, SentryDesign.ISSUE_STATS, {
      startkey: [projectSlug],
      endkey: [projectSlug, {}],
      group_level: 2,
    });
    const docs = await this.couch.getMany<IssueDoc>(res.rows.map((row) => IssueRepository.docId(row.key[1])));
    const summaries: IssueSummary[] = [];
    res.rows.forEach((row, i) => {
      const issue = docs[i];
      if (issue && issue.type === 'issue') summaries.push({ issue, stats: IssueRepository.toStats(row.value) });
    });
    return summaries.sort((a, b) => b.stats.lastSeen.localeCompare(a.stats.lastSeen));
  }

  public async stats(projectSlug: string, issueId: string): Promise<IssueStats | null> {
    const res = await this.couch.view<[string, string], StatsValue>(SentryDesign.NAME, SentryDesign.ISSUE_STATS, {
      key: [projectSlug, issueId],
      group: true,
    });
    const row = res.rows[0];
    return row ? IssueRepository.toStats(row.value) : null;
  }

  /** Issues, events and last event time per project slug. */
  public async totalsByProject(): Promise<Map<string, ProjectTotals>> {
    const [issues, events] = await Promise.all([
      this.couch.view<string, number>(SentryDesign.NAME, SentryDesign.ISSUE_COUNTS, { group: true }),
      this.couch.view<[string], StatsValue>(SentryDesign.NAME, SentryDesign.ISSUE_STATS, { group_level: 1 }),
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

  private static toStats(v: StatsValue): IssueStats {
    return { count: v.count, firstSeen: new Date(v.min).toISOString(), lastSeen: new Date(v.max).toISOString() };
  }
}
