export interface RetryOptions {
  attempts: number;
  /** Linear backoff: delayMs * attempt. */
  delayMs: number;
}

export type RetryListener = (err: unknown, attempt: number) => void;
