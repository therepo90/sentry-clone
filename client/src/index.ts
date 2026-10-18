/**
 * LightyErrors client - Sentry-like API:
 *   import * as Lighty from 'lighty-errors-client';
 *   Lighty.init({ dsn: 'https://<key>@errors.example.com/<project>' });
 *   Lighty.captureException(error);
 *   await Lighty.flush(2000);
 */
import { LightyClient } from './client.js';
import type { CaptureContext, Level, LightyOptions, User } from './client.models.js';

let current: LightyClient | null = null;
let warnedNotInitialized = false;

/** Create the global client (replaces a previous one) and install the process hooks. */
export function init(options: LightyOptions): LightyClient {
  if (current) void current.close(0);
  current = new LightyClient(options).install();
  return current;
}

export function getClient(): LightyClient | null {
  return current;
}

export function captureException(error: unknown, context?: CaptureContext): string {
  return client()?.captureException(error, context) ?? '';
}

export function captureMessage(message: string, levelOrContext?: Level | CaptureContext): string {
  return client()?.captureMessage(message, levelOrContext) ?? '';
}

export function setTag(key: string, value: string | number | boolean): void {
  client()?.setTag(key, value);
}

export function setTags(tags: Record<string, string | number | boolean>): void {
  client()?.setTags(tags);
}

export function setUser(user: User | null): void {
  client()?.setUser(user);
}

export function setExtra(key: string, value: unknown): void {
  client()?.setExtra(key, value);
}

/** Send what is waiting; true when everything reached the server within timeoutMs. */
export async function flush(timeoutMs = 2_000): Promise<boolean> {
  return current ? current.flush(timeoutMs) : true;
}

/** Flush and shut the client down (call it in your graceful shutdown). */
export async function close(timeoutMs = 2_000): Promise<boolean> {
  const c = current;
  current = null;
  return c ? c.close(timeoutMs) : true;
}

function client(): LightyClient | null {
  if (!current && !warnedNotInitialized) {
    warnedNotInitialized = true;
    console.warn('[lighty] call init({ dsn }) before capturing - events are ignored until then');
  }
  return current;
}

export { LightyClient } from './client.js';
export { parseDsn } from './dsn.js';
export type { CaptureContext, Level, LightyEvent, LightyOptions, UnhandledRejectionMode, User } from './client.models.js';
