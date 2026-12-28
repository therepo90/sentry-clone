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

  /** The views of LightyDesign over events and issue_counts, with ranges, limits and groups like CouchDB. */
  public async view<K, V>(_design: string, view: string, query: ViewQuery): Promise<ViewResponse<K, V>> {
    this.failWhenDown();
    const all = [...this.docs.values()] as (EventDoc | IssueDoc)[];
    if (view === LightyDesign.ISSUE_COUNTS) {
      const open = all.filter((d) => d.type === 'issue' && d.status !== 'resolved' && (query.key === undefined || d.projectSlug === query.key));
      return { rows: open.map((d) => ({ id: d._id, key: d.projectSlug, value: null })) } as ViewResponse<K, V>;
    }
    const emitted = all
      .filter((d): d is EventDoc => d.type === 'event')
      .map((d) => ({ id: d._id, key: FakeCouchClient.keyOf(view, d), at: d.receivedAtMs }))
      .filter(({ key }) => FakeCouchClient.isInRange(key, query));
    if (!query.group_level) return { rows: emitted.slice(0, query.limit).map(({ id, key }) => ({ id, key, value: null })) } as ViewResponse<K, V>;
    const groups = new Map<string, number[]>();
    for (const { key, at } of emitted) {
      const group = JSON.stringify(key.slice(0, query.group_level));
      groups.set(group, [...(groups.get(group) ?? []), at]);
    }
    const reduce = (times: number[]) => (view === LightyDesign.ISSUE_STATS ? { count: times.length, min: Math.min(...times), max: Math.max(...times) } : times.length);
    return { rows: [...groups].map(([key, times]) => ({ key: JSON.parse(key), value: reduce(times) })) } as ViewResponse<K, V>;
  }

  private static keyOf(view: string, d: EventDoc): (string | number)[] {
    if (view === LightyDesign.ISSUE_STATS) return [d.projectSlug, d.issueId, d.receivedAtMs];
    if (view === LightyDesign.ISSUE_DAYS) return [d.projectSlug, d.issueId, Math.floor(d.receivedAtMs / 86_400_000)];
    if (view === LightyDesign.EVENTS_BY_ISSUE) return [d.issueId, d.receivedAtMs];
    throw new Error(`fake CouchDB has no view ${view}`);
  }

  /** Ranges start with equal parts, then a number or nothing (startkey) and {} or nothing (endkey). */
  private static isInRange(key: (string | number)[], query: ViewQuery): boolean {
    const [low, high] = (query.descending ? [query.endkey, query.startkey] : [query.startkey, query.endkey]) as [unknown[]?, unknown[]?];
    const isAfterStart = !low || low.every((part, i) => (typeof part === 'number' ? Number(key[i]) >= part : key[i] === part));
    return isAfterStart && (!high || high.every((part, i) => typeof part === 'object' || key[i] === part));
  }

  public fauxtonDocUrl(id: string): string {
    return `http://couch.test/${id}`;
  }

  public async ping(): Promise<boolean> {
    return !this.down;
  }

  private failWhenDown(): void {
    if (this.down) throw new Error('fake CouchDB is down');
  }
}
