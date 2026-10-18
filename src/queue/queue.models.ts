import type { ReportedEvent } from '../issues/issues.models.ts';

/** Payload of an ingest job: the validated event as received by the API. */
export interface IngestJobData {
  projectSlug: string;
  receivedAt: string;
  event: ReportedEvent;
}

/** Payload of a notify job. */
export interface NotifyJobData {
  issueId: string;
  /** Notification round (0 = first appearance); missing on jobs queued before rounds existed. */
  round?: number;
}

/** A pg-boss job as the workers see it (decoupled from pg-boss types). */
export interface QueueJob<T> {
  id: string;
  data: T;
  retryCount: number;
  retryLimit: number;
}

export type JobHandler<T> = (job: QueueJob<T>) => Promise<unknown>;

export interface QueueStateCount {
  queue: string;
  state: string;
  count: number;
}

/** A job that failed at least once (retrying, or failed for good). */
export interface ProblemJob {
  id: string;
  queue: string;
  state: string;
  retryCount: number;
  createdOn: Date;
  completedOn: Date | null;
  error: string;
}
