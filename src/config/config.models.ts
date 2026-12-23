import type { LogLevel } from '../logging/logger.models.ts';
import type { MailProfile } from '../notify/notify.models.ts';

export interface StartupSettings {
  retryAttempts: number;
  retryDelayMs: number;
  shutdownTimeoutMs: number;
  /** When set, the process writes its PID here (used by scripts/app.sh stop). */
  pidFile: string;
}

export interface RequestLogSettings {
  enabled: boolean;
  /** Path prefixes not logged (e.g. /health polled by scripts and Caprover). */
  skipPaths: string[];
}

export interface ApiSettings {
  port: number;
  /** Interface to listen on; empty = all of them. Only this machine while API_SECRET is the example one. */
  listenHost: string;
  /** How many proxies in front of the app may set X-Forwarded-For (0 = ignore the header; Caprover: 1). */
  trustProxyHops: number;
  /** Address of this app as seen by people (links in e-mails and the dashboard), no trailing slash. */
  publicUrl: string;
  bodyLimit: string;
  /** API_SECRET: `Authorization: Bearer <secret>` for the admin API (projects, issues JSON). */
  adminSecret: string;
  requestLog: RequestLogSettings;
  /** Max events in one POST /api/projects/:slug/events/batch. */
  maxBatchEvents: number;
  /** Reporting requests one IP address may send per minute (429 above); 0 = no limit. */
  ingestMaxRequestsPerMin: number;
  /** How long a project (and its key) is cached by the ingest endpoint. */
  projectCacheSec: number;
  /** How many unknown project names are remembered, so made-up names cannot fill the memory. */
  unknownProjectCacheMax: number;
}

export interface DashboardSettings {
  /** Login of the app (/app): the login form, or HTTP Basic auth for scripts calling /app/api. */
  user: string;
  password: string;
  /** APP_LOGIN: true (default) = login form + session cookie; false = the app is open to anyone who can reach it. */
  loginRequired: boolean;
  /** Failed logins of one IP address within the window before it gets 429 (login form, Basic and Bearer together). */
  loginMaxFailures: number;
  loginWindowSec: number;
  /** Every failed login form answer waits this long. */
  loginFailedDelayMs: number;
  /** How long a login lasts (session cookie). */
  sessionTtlHours: number;
  pageSize: number;
  eventsPerIssue: number;
  refreshSec: number;
}

/** Limits applied to reported events (longer texts are truncated, not rejected). */
export interface EventSettings {
  maxMessageChars: number;
  maxStackChars: number;
  maxTags: number;
  /** How many top stack frames identify an issue. */
  fingerprintFrames: number;
}

export interface CouchSettings {
  url: string;
  /** Address of CouchDB as seen from your browser (links to Fauxton in the dashboard). */
  publicUrl: string;
  user: string;
  password: string;
  db: string;
  timeoutMs: number;
  retryLimit: number;
}

/** One pg-boss queue and how its workers run. */
export interface QueueDefinition {
  name: string;
  /** Jobs processed in parallel by this process. */
  concurrency: number;
  retryLimit: number;
  retryDelaySec: number;
  retryBackoff: boolean;
  /** A job running longer than this is considered dead and retried. */
  expireInSeconds: number;
}

export interface QueueSettings {
  databaseUrl: string;
  schema: string;
  pollingIntervalSec: number;
  /** Finished jobs are kept in the pg-boss archive this many days (failed ones are visible in the app under Maintenance > Queue). */
  archiveDays: number;
  ingest: QueueDefinition;
  notify: QueueDefinition;
}

export interface MailSettings {
  /** Used until e-mail settings are saved in the app (Settings > E-mail); from MAIL_* / SMTP_* in .env. */
  defaults: MailProfile;
  /** MAIL_TO: who gets alerts until the e-mail settings are saved in the app. */
  recipients: string[];
  /** Prepended to every subject (followed by a space), e.g. "MyCompany"; also editable in the app. */
  subjectPrefix: string;
  /** Timeouts stay in .env: they bound how long a notify job may run (NOTIFY_EXPIRE_SEC). */
  httpTimeoutMs: number;
  smtpTimeoutMs: number;
  /** Optional link to a mail UI (Mailpit in dev), shown under Maintenance in the app. */
  uiUrl: string;
}

/** Built front-ends served by the API. */
export interface SitesSettings {
  /** web/dist - the app at /app. */
  webDir: string;
  /** landing/dist - landing page and pricing at /. */
  landingDir: string;
}

export interface AppConfig {
  logLevel: LogLevel;
  startup: StartupSettings;
  api: ApiSettings;
  dashboard: DashboardSettings;
  events: EventSettings;
  couch: CouchSettings;
  queue: QueueSettings;
  mail: MailSettings;
  sites: SitesSettings;
}

export interface ConfigIssue {
  path: string;
  message: string;
}
