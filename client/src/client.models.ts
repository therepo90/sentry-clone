export const LEVELS = ['fatal', 'error', 'warning', 'info', 'debug'] as const;

export type Level = (typeof LEVELS)[number];

export const LOG_LEVELS = ['debug', 'log', 'info', 'warning', 'error'] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

/** One line of the app's log, kept in memory and sent with the next event (like Sentry's breadcrumbs). */
export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  /** Structured fields of the log line (JSON). */
  data?: Record<string, unknown>;
}

export interface User {
  id?: string;
  email?: string;
  username?: string;
  ip?: string;
  [key: string]: string | undefined;
}

export interface RequestInfo {
  method?: string;
  url?: string;
}

/** Extra data for one captured event (merged over the global scope). */
export interface CaptureContext {
  level?: Level;
  tags?: Record<string, string | number | boolean>;
  /** What this event is about: any JSON fields (order id, input, state...). Shown as "Context" on the event. */
  extra?: Record<string, unknown>;
  user?: User;
  /** Custom grouping: events with the same fingerprint end up in one issue. */
  fingerprint?: string[];
  request?: RequestInfo;
}

/** What unhandled promise rejections do: warn = report and keep running (Sentry's default), strict = report and exit(1). */
export type UnhandledRejectionMode = 'warn' | 'strict' | 'none';

export interface LightyOptions {
  /** `https://<projectKey>@<host>/<projectSlug>` - shown on the project page of the dashboard. */
  dsn: string;
  /** Name of this application, e.g. "shop-api": many can report to one project, and the issues are filtered by it. */
  app: string;
  environment?: string;
  release?: string;
  serverName?: string;
  /** false = capture* do nothing (e.g. in tests). Default true. */
  enabled?: boolean;
  /** Send as soon as this many events are waiting. Default 20. */
  maxBatchSize?: number;
  /** ...or when this much time passed since the oldest waiting event. Default 5000 ms. */
  flushIntervalMs?: number;
  /** Events kept while the server is unreachable; the oldest are dropped beyond. Default 1000. */
  maxQueueSize?: number;
  /** Timeout of one HTTP request. Default 10000 ms. */
  requestTimeoutMs?: number;
  /** Report uncaught exceptions (Node). Default true. */
  captureUncaught?: boolean;
  /** After an uncaught exception: report, flush, print it and exit(1) like Node would. Default true. */
  exitOnUncaught?: boolean;
  unhandledRejections?: UnhandledRejectionMode;
  /** How long the exit hooks wait for the last events to be sent. Default 2000 ms. */
  shutdownTimeoutMs?: number;
  /** Change or drop (return null) an event before it is queued. */
  beforeSend?: (event: LightyEvent) => LightyEvent | null;
  /** Tags on every event. */
  tags?: Record<string, string>;
  /** Context on every event (merged under setExtra/setContext and the capture's own extra). */
  extra?: Record<string, unknown>;
  /** Record console.debug/log/info/warn/error and send the recent lines with every event. Default true. */
  captureConsole?: boolean;
  /** How many recent log lines are kept and sent with an event. Default 100 (0 = none). */
  maxLogs?: number;
  /** Log what the client does to the console. */
  debug?: boolean;
}

export interface ResolvedOptions extends Required<Omit<LightyOptions, 'beforeSend' | 'environment' | 'release' | 'serverName' | 'tags' | 'extra'>> {
  environment: string;
  release: string;
  serverName: string;
  tags: Record<string, string>;
  extra: Record<string, unknown>;
  beforeSend: ((event: LightyEvent) => LightyEvent | null) | null;
}

export interface ParsedDsn {
  /** e.g. https://errors.example.com/base */
  baseUrl: string;
  projectKey: string;
  projectSlug: string;
}

export interface ExceptionPayload {
  type: string;
  value: string;
  stacktrace: string;
}

/** Wire format of one event (POST /api/projects/:slug/events/batch). */
export interface LightyEvent {
  app: string;
  eventId: string;
  timestamp: string;
  level: Level;
  message?: string;
  exception?: ExceptionPayload;
  fingerprint?: string[];
  environment?: string;
  release?: string;
  serverName?: string;
  tags?: Record<string, string>;
  user?: Record<string, string>;
  extra?: Record<string, unknown>;
  request?: { method: string; url: string };
  /** The app's recent log lines, oldest first. */
  logs?: LogEntry[];
}

export interface BatchResult {
  index: number;
  status: 'queued' | 'duplicate' | 'invalid';
  eventId?: string;
  errors?: { path: string; message: string }[];
}

/** sent = done; retry = keep the events and try later; drop = the server refused them for good. */
export type SendOutcome =
  | { kind: 'sent'; invalid: BatchResult[] }
  | { kind: 'retry'; reason: string }
  | { kind: 'too-large' }
  | { kind: 'drop'; reason: string };
