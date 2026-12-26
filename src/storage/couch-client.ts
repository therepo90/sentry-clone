import got, { type Got } from 'got';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import { CouchError } from './couch-error.ts';
import type {
  AllDocsResponse,
  BulkDocsRow,
  CouchDoc,
  CreateOutcome,
  DesignDoc,
  ViewQuery,
  ViewResponse,
} from './couch.models.ts';

/**
 * Minimal CouchDB client on top of got for one database. All documents (projects, issues, events)
 * live in COUCHDB_DB and are told apart by an id prefix and a `type` field.
 */
@injectable()
export class CouchClient {
  private static readonly SYSTEM_DBS = ['_users', '_replicator'] as const;
  private static readonly UPDATE_CONFLICT_ATTEMPTS = 5;
  private static readonly PING_TIMEOUT_MS = 3_000;
  private static readonly JSON_PARAMS = new Set(['key', 'startkey', 'endkey']);

  private readonly http: Got;
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'couch' });
    this.http = got.extend({
      prefixUrl: config.couch.url,
      username: config.couch.user,
      password: config.couch.password,
      responseType: 'json',
      throwHttpErrors: false,
      timeout: { request: config.couch.timeoutMs },
      // PUT is safe to retry: create-only PUTs answer 409 the second time, updates carry a _rev.
      retry: { limit: config.couch.retryLimit, methods: ['GET', 'PUT', 'HEAD', 'POST'] },
    });
  }

  private get db(): string {
    return encodeURIComponent(this.config.couch.db);
  }

  /** Create the system DBs (single-node setup), the database and the given design docs. Idempotent. */
  public async init(designs: readonly DesignDoc[]): Promise<void> {
    for (const name of [...CouchClient.SYSTEM_DBS, this.config.couch.db]) {
      const res = await this.http.put(encodeURIComponent(name));
      if (![201, 202, 412].includes(res.statusCode)) throw new CouchError(`create db ${name}`, res.statusCode, res.body);
    }
    for (const design of designs) await this.ensureDesign(design);
    this.logger.info('couchdb ready', { db: this.config.couch.db });
  }

  public async get<T extends CouchDoc>(id: string): Promise<T | null> {
    const res = await this.http.get<T>(this.docPath(id));
    if (res.statusCode === 404) return null;
    if (res.statusCode !== 200) throw new CouchError(`GET ${id}`, res.statusCode, res.body);
    return res.body;
  }

  /** Write a new document; never overwrites an existing one. */
  public async create<T extends CouchDoc>(doc: T): Promise<CreateOutcome> {
    const { _rev: _ignored, ...body } = doc;
    const res = await this.http.put(this.docPath(doc._id), { json: body });
    if (res.statusCode === 201 || res.statusCode === 202) return 'created';
    if (res.statusCode === 409) return 'exists';
    throw new CouchError(`create ${doc._id}`, res.statusCode, res.body);
  }

  /**
   * Read-modify-write with optimistic locking. `mutate` returns the new document, or null to leave it as it is.
   * Returns the stored document (null if it does not exist).
   */
  public async update<T extends CouchDoc>(id: string, mutate: (current: T) => T | null): Promise<T | null> {
    for (let attempt = 1; attempt <= CouchClient.UPDATE_CONFLICT_ATTEMPTS; attempt++) {
      const current = await this.get<T>(id);
      if (!current) return null;
      const next = mutate(current);
      if (!next) return current;
      const res = await this.http.put<{ rev: string }>(this.docPath(id), { json: { ...next, _id: id, _rev: current._rev } });
      if (res.statusCode === 201 || res.statusCode === 202) return { ...next, _id: id, _rev: res.body.rev };
      if (res.statusCode !== 409) throw new CouchError(`update ${id}`, res.statusCode, res.body);
    }
    throw new CouchError(`update ${id} (too many conflicts)`, 409, null);
  }

  /** Documents for the given ids, in the same order (null = missing or deleted). */
  public async getMany<T extends CouchDoc>(ids: readonly string[]): Promise<(T | null)[]> {
    if (ids.length === 0) return [];
    const res = await this.http.post<AllDocsResponse<T>>(`${this.db}/_all_docs`, {
      searchParams: { include_docs: 'true' },
      json: { keys: ids },
    });
    if (res.statusCode !== 200) throw new CouchError('_all_docs (keys)', res.statusCode, res.body);
    return res.body.rows.map((row) => row.doc ?? null);
  }

  /** Delete documents by id, whatever their revision. Missing ones are skipped. Returns how many were deleted. */
  public async deleteMany(ids: readonly string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const found = await this.http.post<AllDocsResponse<never>>(`${this.db}/_all_docs`, { json: { keys: ids } });
    if (found.statusCode !== 200) throw new CouchError('_all_docs (revisions)', found.statusCode, found.body);
    const docs = found.body.rows.flatMap((row) => (row.id && row.value && !row.value.deleted ? [{ _id: row.id, _rev: row.value.rev, _deleted: true }] : []));
    if (docs.length === 0) return 0;
    // no retry: repeated after a lost answer it would report conflicts for documents that are gone
    const res = await this.http.post<BulkDocsRow[]>(`${this.db}/_bulk_docs`, { json: { docs }, retry: { limit: 0 } });
    if (res.statusCode !== 201 && res.statusCode !== 202) throw new CouchError('_bulk_docs (delete)', res.statusCode, res.body);
    return res.body.filter((row) => !row.error).length;
  }

  /** All documents whose id starts with `prefix`, ordered by id. */
  public async listByPrefix<T extends CouchDoc>(prefix: string, limit: number): Promise<T[]> {
    const res = await this.http.get<AllDocsResponse<T>>(`${this.db}/_all_docs`, {
      searchParams: {
        include_docs: 'true',
        startkey: JSON.stringify(prefix),
        endkey: JSON.stringify(`${prefix}￰`),
        limit: String(limit),
      },
    });
    if (res.statusCode !== 200) throw new CouchError(`_all_docs (${prefix})`, res.statusCode, res.body);
    return res.body.rows.flatMap((row) => (row.doc ? [row.doc] : []));
  }

  public async view<K, V, D = never>(design: string, view: string, query: ViewQuery): Promise<ViewResponse<K, V, D>> {
    const res = await this.http.get<ViewResponse<K, V, D>>(`${this.db}/_design/${design}/_view/${view}`, {
      searchParams: CouchClient.toSearchParams(query),
    });
    if (res.statusCode !== 200) throw new CouchError(`view ${design}/${view}`, res.statusCode, res.body);
    return res.body;
  }

  public async ping(): Promise<boolean> {
    try {
      const res = await this.http.get('_up', { retry: { limit: 0 }, timeout: { request: CouchClient.PING_TIMEOUT_MS } });
      return res.statusCode === 200;
    } catch {
      return false;
    }
  }

  /** Link to a document in Fauxton (CouchDB's built-in web UI). */
  public fauxtonDocUrl(id: string): string {
    return `${this.config.couch.publicUrl}/_utils/#database/${this.db}/${encodeURIComponent(id)}`;
  }

  public fauxtonDbUrl(): string {
    return `${this.config.couch.publicUrl}/_utils/#database/${this.db}/_all_docs`;
  }

  /** Create or update a design doc when its views changed (views are rebuilt by CouchDB on the next query). */
  private async ensureDesign(design: DesignDoc): Promise<void> {
    const current = await this.get<DesignDoc>(design._id);
    if (current && JSON.stringify(current.views) === JSON.stringify(design.views)) return;
    const res = await this.http.put(this.docPath(design._id), {
      json: { ...design, ...(current?._rev ? { _rev: current._rev } : {}) },
    });
    if (res.statusCode !== 201 && res.statusCode !== 202) throw new CouchError(`PUT ${design._id}`, res.statusCode, res.body);
    this.logger.info('design doc updated', { id: design._id });
  }

  /** Design doc ids keep their slash ("_design/x"); everything else is one encoded path segment. */
  private docPath(id: string): string {
    const encoded = id.startsWith('_design/') ? `_design/${encodeURIComponent(id.slice('_design/'.length))}` : encodeURIComponent(id);
    return `${this.db}/${encoded}`;
  }

  private static toSearchParams(query: ViewQuery): Record<string, string> {
    const params: Record<string, string> = {};
    for (const [name, value] of Object.entries(query)) {
      if (value === undefined) continue;
      params[name] = CouchClient.JSON_PARAMS.has(name) ? JSON.stringify(value) : String(value);
    }
    return params;
  }
}
