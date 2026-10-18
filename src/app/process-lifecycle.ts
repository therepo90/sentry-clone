import { rmSync, writeFileSync } from 'node:fs';
import type { AppConfig } from '../config/config.models.ts';
import type { Logger } from '../logging/logger.ts';
import { RetryPolicy } from '../retry/retry-policy.ts';
import type { Startable } from './app.models.ts';

/**
 * Shared process plumbing for the application:
 * pid file, signal handling, startup retries and ordered, time-boxed shutdown.
 */
export class ProcessLifecycle {
  private readonly started: Startable[] = [];
  private stopping = false;

  public constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
  ) {}

  /** Start parts in order; parts are stopped in reverse order on shutdown. */
  public async start(parts: readonly Startable[]): Promise<void> {
    this.writePidFile();
    this.installSignalHandlers();
    for (const part of parts) {
      await part.start();
      this.started.push(part);
    }
  }

  /** Retry a startup step (e.g. dependency still booting). */
  public retrying<T>(name: string, operation: () => Promise<T>): Promise<T> {
    const retry = new RetryPolicy({
      attempts: this.config.startup.retryAttempts,
      delayMs: this.config.startup.retryDelayMs,
    });
    return retry.execute(operation, (err, attempt) => this.logger.warn(`${name} failed, retrying`, { attempt, err }));
  }

  public async shutdown(signal: string): Promise<void> {
    if (this.stopping) return;
    this.stopping = true;
    this.logger.info('shutting down', { signal });
    const force = setTimeout(() => process.exit(1), this.config.startup.shutdownTimeoutMs).unref();
    for (const part of [...this.started].reverse()) {
      await part.stop().catch((err: unknown) => this.logger.error('error during shutdown', { err }));
    }
    clearTimeout(force);
    this.removePidFile();
    process.exit(0);
  }

  private installSignalHandlers(): void {
    process.on('SIGINT', () => void this.shutdown('SIGINT'));
    process.on('SIGTERM', () => void this.shutdown('SIGTERM'));
    process.on('unhandledRejection', (err) => this.logger.error('unhandled rejection', { err }));
  }

  private writePidFile(): void {
    if (!this.config.startup.pidFile) return;
    writeFileSync(this.config.startup.pidFile, String(process.pid));
    process.on('exit', () => this.removePidFile());
  }

  private removePidFile(): void {
    if (this.config.startup.pidFile) rmSync(this.config.startup.pidFile, { force: true });
  }
}
