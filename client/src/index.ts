/**
 * LightyErrors client - Sentry-like API:
 *   import { Lighty } from 'lighty-errors-client';
 *   Lighty.init({ dsn: 'https://<key>@errors.example.com/<project>', extra: { service: 'shop' } });
 *   Lighty.captureException(error, { extra: { orderId } });
 *   await Lighty.flush(2000);
 */
import { LightyClient } from './client.js';
import type { CaptureContext, Level, LightyOptions, LogLevel, User } from './client.models.js';

let current: LightyClient | null = null;
let warnedNotInitialized = false;

function client(): LightyClient | null {
  if (!current && !warnedNotInitialized) {
    warnedNotInitialized = true;
    console.warn('[lighty] call Lighty.init({ dsn }) before capturing - events are ignored until then');
  }
  return current;
}

/** The global client. Every method is safe to call before init (it does nothing then). */
export const Lighty = {
  /** Create the global client (replaces a previous one), start recording the console and install the process hooks. */
  init(options: LightyOptions): LightyClient {
    if (current) void current.close(0);
    current = new LightyClient(options).install();
    return current;
  },

  getClient(): LightyClient | null {
    return current;
  },

  /** Report an error. `context.extra` = what this event is about. Returns the event id. */
  captureException(error: unknown, context?: CaptureContext): string {
    return client()?.captureException(error, context) ?? '';
  },

  captureMessage(message: string, levelOrContext?: Level | CaptureContext): string {
    return client()?.captureMessage(message, levelOrContext) ?? '';
  },

  setTag(key: string, value: string | number | boolean): void {
    client()?.setTag(key, value);
  },

  setTags(tags: Record<string, string | number | boolean>): void {
    client()?.setTags(tags);
  },

  setUser(user: User | null): void {
    client()?.setUser(user);
  },

  /** Context sent with every following event. */
  setExtra(key: string, value: unknown): void {
    client()?.setExtra(key, value);
  },

  setExtras(extras: Record<string, unknown>): void {
    client()?.setExtras(extras);
  },

  /** A named group of context, e.g. setContext('order', { id, total }); null removes it. */
  setContext(name: string, context: Record<string, unknown> | null): void {
    client()?.setContext(name, context);
  },

  /** Add a line to the log that goes with the next events (console.* is recorded automatically). */
  addLog(message: string, data?: Record<string, unknown>, level?: LogLevel): void {
    client()?.addLog(message, data, level);
  },

  /** Send what is waiting; true when everything reached the server within timeoutMs. */
  async flush(timeoutMs = 2_000): Promise<boolean> {
    return current ? current.flush(timeoutMs) : true;
  },

  /** Flush and shut the client down (call it in your graceful shutdown). */
  async close(timeoutMs = 2_000): Promise<boolean> {
    const c = current;
    current = null;
    return c ? c.close(timeoutMs) : true;
  },
};

export default Lighty;
export const { init, getClient, captureException, captureMessage, setTag, setTags, setUser, setExtra, setExtras, setContext, addLog, flush, close } = Lighty;
export { LightyClient } from './client.js';
export { parseDsn } from './dsn.js';
export type { CaptureContext, Level, LightyEvent, LightyOptions, LogEntry, LogLevel, UnhandledRejectionMode, User } from './client.models.js';
