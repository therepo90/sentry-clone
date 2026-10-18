import type { ReportedEvent } from '../issues/issues.models.ts';

export interface ValidationError {
  path: string;
  message: string;
}

export type EventCheck = { ok: true; event: ReportedEvent } | { ok: false; errors: ValidationError[] };

/** queued = new; duplicate = an event with this eventId was already accepted (safe client retry). */
export type IngestStatus = 'queued' | 'duplicate';

/** What POST /api/projects/:slug/events answers. */
export interface IngestResponse {
  eventId: string;
  status: IngestStatus;
}

export type BatchItemResult =
  | { index: number; eventId: string; status: IngestStatus }
  | { index: number; status: 'invalid'; errors: ValidationError[] };

/** What POST /api/projects/:slug/events/batch answers (one entry per event, in order). */
export interface BatchResponse {
  accepted: number;
  invalid: number;
  results: BatchItemResult[];
}

/** What the ingest worker did with one event (stored as the pg-boss job output). */
export interface IngestOutcome {
  issueId: string;
  newIssue: boolean;
  /** The issue was resolved and this event brought it back. */
  reopened: boolean;
  eventStored: boolean;
  notificationQueued: boolean;
}
