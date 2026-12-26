/** Every stored document. */
export interface CouchDoc {
  _id: string;
  _rev?: string;
}

/** Outcome of a create-only write: CouchDB refuses to overwrite without a _rev, which makes writes idempotent. */
export type CreateOutcome = 'created' | 'exists';

export interface DesignView {
  /** CouchDB JavaScript map function (ES5, runs inside CouchDB). */
  map: string;
  reduce?: string;
}

export interface DesignDoc extends CouchDoc {
  language: 'javascript';
  views: Record<string, DesignView>;
}

/** Query parameters of a view request; keys are JSON-encoded on the wire. */
export interface ViewQuery {
  key?: unknown;
  startkey?: unknown;
  endkey?: unknown;
  group?: boolean;
  group_level?: number;
  reduce?: boolean;
  descending?: boolean;
  limit?: number;
  include_docs?: boolean;
}

export interface ViewRow<K, V, D = never> {
  id?: string;
  key: K;
  value: V;
  doc?: D | null;
}

export interface ViewResponse<K, V, D = never> {
  rows: ViewRow<K, V, D>[];
}

/** Value of the built-in `_stats` reduce. */
export interface StatsValue {
  sum: number;
  count: number;
  min: number;
  max: number;
  sumsqr: number;
}

export interface AllDocsRow<D> {
  id?: string;
  key: string;
  value?: { rev: string; deleted?: boolean };
  doc?: D | null;
  error?: string;
}

/** One entry of the answer of _bulk_docs: `error` when this document was not written. */
export interface BulkDocsRow {
  id: string;
  rev?: string;
  error?: string;
  reason?: string;
}

export interface AllDocsResponse<D> {
  rows: AllDocsRow<D>[];
}
