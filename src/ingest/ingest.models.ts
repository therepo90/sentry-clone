/** What POST /api/projects/:slug/events answers. */
export interface IngestResponse {
  eventId: string;
  /** duplicate = an event with this eventId is already queued (safe client retry). */
  status: 'queued' | 'duplicate';
}

/** What the ingest worker did with one event (stored as the pg-boss job output). */
export interface IngestOutcome {
  issueId: string;
  newIssue: boolean;
  eventStored: boolean;
  notificationQueued: boolean;
}
