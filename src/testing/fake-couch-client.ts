import type { CouchDoc, CreateOutcome } from '../storage/couch.models.ts';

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

  public async ping(): Promise<boolean> {
    return !this.down;
  }

  private failWhenDown(): void {
    if (this.down) throw new Error('fake CouchDB is down');
  }
}
