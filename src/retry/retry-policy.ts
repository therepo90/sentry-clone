import type { RetryListener, RetryOptions } from './retry.models.ts';

/** Retries an async operation with linear backoff. */
export class RetryPolicy {
  public constructor(private readonly options: RetryOptions) {}

  public async execute<T>(operation: () => Promise<T>, onRetry?: RetryListener): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await operation();
      } catch (err) {
        if (attempt >= this.options.attempts) throw err;
        onRetry?.(err, attempt);
        await RetryPolicy.sleep(this.options.delayMs * attempt);
      }
    }
  }

  private static sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
