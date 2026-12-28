import type { EventDoc, IssueDoc } from '../issues/issues.models.ts';
import type { CouchDoc, CreateOutcome, ViewQuery, ViewResponse } from '../storage/couch.models.ts';
import { LightyDesign } from '../storage/lighty-design.ts';

/** In-memory stand-in for CouchClient: documents by id, a switch for an outage and a counter of reads. */
export class FakeCouchClient {
  public readonly docs = new Map<string, CouchDoc>();
  public down = false;
  public reads = 0;

  public async get<T extends CouchDoc>(id: string): Promise<T | null> {
    this.reads++;
    this.failWhenDown();
    return (this.docs.get(id) as T | undefined) ?? null;
  }

  public async create<T extends CouchDoc>(doc: T): Promise<CreateOutcome> {
    this.failWhenDown();
    if (this.docs.has(doc._id)) return 'exists';
    this.docs.set(doc._id, doc);
    return 'created';
  }

  public async update<T extends CouchDoc>(id: string, mutate: (current: T) => T | null): Promise<T | null> {
    this.failWhenDown();
    const current = this.docs.get(id) as T | undefined;
    if (!current) return null;
    const next = mutate(current);
    if (next) this.docs.set(id, next);
    return next ?? current;
  }

  public async listByPrefix<T extends CouchDoc>(prefix: string, limit: number): Promise<T[]> {
    this.failWhenDown();
    return [...this.docs.values()].filter((d) => d._id.startsWith(prefix)).slice(0, limit) as T[];
  }

  public async getMany<T extends CouchDoc>(ids: readonly string[]): Promise<(T | null)[]> {
    this.failWhenDown();
    return ids.map((id) => (this.docs.get(id) as T | undefined) ?? null);
  }

  public async deleteMany(ids: readonly string[]): Promise<number> {
    this.failWhenDown();
    return ids.filter((id) => this.docs.delete(id)).length;
  }

  /** The issue_stats and issue_counts views of one project; issue_stats with _stats values per issue (group_level 2). */
  public async view<K, V>(_design: string, view: string, query: ViewQuery): Promise<ViewResponse<K, V>> {
    this.failWhenDown();
    const all = [...this.docs.values()] as (EventDoc | IssueDoc)[];
    if (view === LightyDesign.ISSUE_COUNTS) {
      const rows = all.filter((d) => d.type === 'issue' && d.status !== 'resolved' && d.projectSlug === query.key).map((d) => ({ id: d._id, key: query.key, value: null }));
      return { rows } as ViewResponse<K, V>;
    }
    if (view !== LightyDesign.ISSUE_STATS) throw new Error(`fake CouchDB has no view ${view}`);
    const [slug, onlyIssue, fromMs = 0] = query.startkey as [string, string?, number?];
    const events = all.filter(
      (d): d is EventDoc => d.type === 'event' && d.projectSlug === slug && (!onlyIssue || (d.issueId === onlyIssue && d.receivedAtMs >= fromMs)),
    );
    const rows =
      query.reduce === false
        ? events.slice(0, query.limit).map((d) => ({ id: d._id, key: [slug, d.issueId], value: null }))
        : [...new Set(events.map((d) => d.issueId))].map((issueId) => {
            const times = events.filter((d) => d.issueId === issueId).map((d) => d.receivedAtMs);
            return { key: [slug, issueId], value: { count: times.length, min: Math.min(...times), max: Math.max(...times) } };
          });
    return { rows } as ViewResponse<K, V>;
  }

  public async ping(): Promise<boolean> {
    return !this.down;
  }

  private failWhenDown(): void {
    if (this.down) throw new Error('fake CouchDB is down');
  }
}
