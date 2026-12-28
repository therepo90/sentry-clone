import { resolve } from 'node:path';
import { z } from 'zod';
import { LOG_LEVELS } from '../logging/logger.models.ts';
import { MAIL_HTTP_BODY_FORMATS, MAIL_TRANSPORTS } from '../notify/notify.models.ts';
import type { AppConfig } from './config.models.ts';

/*
 * Env -> AppConfig. All defaults live here. Values arrive as strings (empty
 * strings are dropped by ConfigLoader first), zod coerces + validates them.
 */

const int = (def: number) => z.coerce.number().int().nonnegative().default(def);
const positiveInt = (def: number) => z.coerce.number().int().positive().default(def);
const flag = (def: boolean) =>
  z
    .enum(['true', 'false', '1', '0', 'yes', 'no', 'on', 'off'])
    .default(def ? 'true' : 'false')
    .transform((v) => ['true', '1', 'yes', 'on'].includes(v));
const csv = (def: string) =>
  z
    .string()
    .default(def)
    .transform((v) =>
      v
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean),
    );
const sqlIdentifier = z.string().regex(/^[a-z_][a-z0-9_]*$/, 'must be a lowercase SQL identifier');
const queueName = z.string().regex(/^[a-z][a-z0-9_-]*$/, 'lowercase letters, digits, "-" and "_"');
const noTrailingSlash = (v: string) => v.replace(/\/+$/, '');

const LOOPBACK = '127.0.0.1';
const LOCAL_HOSTS = ['localhost', LOOPBACK, '[::1]'];
/** The value in .env.example: public, so good enough only for this machine. */
const SAMPLE_SECRET = 'dev-secret-change-me-in-production';
/** "<...>" copied from caprover.env.example without filling it in. */
const isPlaceholder = (v: string) => v.startsWith('<') && v.endsWith('>');

export const envSchema = z
  .object({
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),

    STARTUP_RETRY_ATTEMPTS: positiveInt(10),
    STARTUP_RETRY_DELAY_MS: int(1_000),
    SHUTDOWN_TIMEOUT_MS: positiveInt(30_000),
    PID_FILE: z.string().default(''),

    PORT: positiveInt(3000),
    // empty = every interface, or only this machine while API_SECRET is the example one
    LISTEN_HOST: z.string().default(''),
    TRUST_PROXY_HOPS: int(0),
    PUBLIC_URL: z.url().optional(),
    API_BODY_LIMIT: z.string().regex(/^\d+(b|kb|mb)$/i, 'e.g. 1mb').default('1mb'),
    INGEST_MAX_BATCH: positiveInt(100),
    INGEST_MAX_REQUESTS_PER_MIN: int(600),
    API_SECRET: z.string().min(16, 'set API_SECRET to a random string of at least 16 characters (e.g. openssl rand -hex 32)'),
    API_LOG_REQUESTS: flag(true),
    API_LOG_SKIP: csv('/health,/metrics'),
    PROJECT_CACHE_SEC: int(30),
    UNKNOWN_PROJECT_CACHE_MAX: positiveInt(1_000),

    DASHBOARD_USER: z.string().min(1).default('admin'),
    // empty = use API_SECRET as the dashboard password
    DASHBOARD_PASSWORD: z.string().default(''),
    APP_LOGIN: flag(true),
    LOGIN_MAX_FAILURES: positiveInt(10),
    LOGIN_WINDOW_SEC: positiveInt(900),
    LOGIN_FAILED_DELAY_MS: int(600),
    SESSION_TTL_HOURS: positiveInt(168),
    DASHBOARD_PAGE_SIZE: positiveInt(100),
    DASHBOARD_EVENTS_PER_ISSUE: positiveInt(20),
    DASHBOARD_REFRESH_SEC: int(0),

    EVENT_MAX_MESSAGE_CHARS: positiveInt(8_192),
    EVENT_MAX_STACK_CHARS: positiveInt(65_536),
    EVENT_MAX_TAGS: positiveInt(50),
    FINGERPRINT_FRAMES: positiveInt(5),

    COUCHDB_URL: z.url().default('http://localhost:5984'),
    COUCHDB_PUBLIC_URL: z.url().optional(),
    COUCHDB_USER: z.string().min(1).default('admin'),
    COUCHDB_PASSWORD: z.string().min(1).default('admin'),
    COUCHDB_DB: z.string().regex(/^[a-z][a-z0-9_$()+/-]*$/, 'invalid CouchDB database name').default('lighty'),
    COUCHDB_TIMEOUT_MS: positiveInt(10_000),
    COUCHDB_RETRY_LIMIT: int(2),

    DATABASE_URL: z.string().min(1).default('postgres://lighty:lighty@localhost:5433/lighty'),
    PGBOSS_SCHEMA: sqlIdentifier.default('pgboss'),
    QUEUE_POLL_INTERVAL_SEC: positiveInt(1),
    JOB_ARCHIVE_DAYS: positiveInt(7),

    INGEST_QUEUE: queueName.default('ingest'),
    INGEST_CONCURRENCY: positiveInt(4),
    INGEST_RETRY_LIMIT: int(12),
    INGEST_RETRY_DELAY_SEC: positiveInt(5),
    INGEST_RETRY_BACKOFF: flag(true),
    INGEST_EXPIRE_SEC: positiveInt(60),

    NOTIFY_QUEUE: queueName.default('notify'),
    NOTIFY_CONCURRENCY: positiveInt(2),
    NOTIFY_RETRY_LIMIT: int(10),
    NOTIFY_RETRY_DELAY_SEC: positiveInt(30),
    NOTIFY_RETRY_BACKOFF: flag(true),
    NOTIFY_EXPIRE_SEC: positiveInt(180),

    MAIL_TRANSPORT: z.enum(MAIL_TRANSPORTS).default('log'),
    MAIL_SUBJECT_PREFIX: z.string().default(''),
    // comma-separated: who gets alerts until the e-mail settings are saved in the app
    MAIL_TO: z
      .string()
      .default('')
      .transform((s) => [...new Set(s.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean))])
      .pipe(z.array(z.email())),
    MAIL_HTTP_URL: z.url().optional(),
    MAIL_HTTP_PASSWORD: z.string().default(''),
    MAIL_HTTP_TIMEOUT_MS: positiveInt(15_000),
    MAIL_HTTP_SENDER: z.string().default('internal'),
    MAIL_HTTP_BODY: z.enum(MAIL_HTTP_BODY_FORMATS).default('html'),

    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
    SMTP_SECURE: flag(false),
    SMTP_USER: z.string().default(''),
    SMTP_PASSWORD: z.string().default(''),
    SMTP_TIMEOUT_MS: positiveInt(15_000),
    MAIL_FROM: z.string().min(3).default('LightyErrors <errors@localhost>'),
    MAIL_UI_URL: z.url().optional(),

    WEB_DIST_DIR: z.string().min(1).default('web/dist'),
    LANDING_DIST_DIR: z.string().min(1).default('landing/dist'),
  })
  .superRefine((env, ctx) => {
    if (env.INGEST_QUEUE === env.NOTIFY_QUEUE) {
      ctx.addIssue({ code: 'custom', path: ['NOTIFY_QUEUE'], message: 'must differ from INGEST_QUEUE' });
    }
    for (const name of ['API_SECRET', 'DASHBOARD_PASSWORD'] as const) {
      if (isPlaceholder(env[name])) ctx.addIssue({ code: 'custom', path: [name], message: 'still the placeholder from the example, set your own value' });
    }
    if (env.API_SECRET === SAMPLE_SECRET && env.PUBLIC_URL && !LOCAL_HOSTS.includes(new URL(env.PUBLIC_URL).hostname)) {
      ctx.addIssue({
        code: 'custom',
        path: ['API_SECRET'],
        message: 'the example value works only with PUBLIC_URL on localhost, generate your own (openssl rand -hex 32)',
      });
    }
    if (env.DASHBOARD_PASSWORD && env.DASHBOARD_PASSWORD.length < 8) {
      ctx.addIssue({ code: 'custom', path: ['DASHBOARD_PASSWORD'], message: 'must be at least 8 characters (or empty = API_SECRET)' });
    }
    // An ingest job makes up to ~4 CouchDB calls; it must not be declared dead while one is still running.
    if (env.INGEST_EXPIRE_SEC * 1000 < 4 * env.COUCHDB_TIMEOUT_MS) {
      ctx.addIssue({ code: 'custom', path: ['INGEST_EXPIRE_SEC'], message: 'must be >= 4 * COUCHDB_TIMEOUT_MS / 1000' });
    }
    // A notify attempt may use 80% of NOTIFY_EXPIRE_SEC: 3 reads + at least one recipient (send + 2 writes).
    // The transport can be changed in the app at runtime, so the slowest one (SMTP: 3 timeouts) counts.
    const maxSendMs = Math.max(env.MAIL_HTTP_TIMEOUT_MS, 3 * env.SMTP_TIMEOUT_MS);
    const needMs = 3 * env.COUCHDB_TIMEOUT_MS + maxSendMs + 2 * env.COUCHDB_TIMEOUT_MS;
    if (env.NOTIFY_EXPIRE_SEC * 1000 * 0.8 < needMs) {
      ctx.addIssue({
        code: 'custom',
        path: ['NOTIFY_EXPIRE_SEC'],
        message: `must be >= ${Math.ceil(needMs / 800)} (5 CouchDB timeouts + the slowest send, 80% budget)`,
      });
    }
    if (env.MAIL_TRANSPORT === 'http' && !env.MAIL_HTTP_URL) {
      ctx.addIssue({ code: 'custom', path: ['MAIL_HTTP_URL'], message: 'required for MAIL_TRANSPORT=http' });
    }
    if (env.SMTP_USER && !env.SMTP_PASSWORD) {
      ctx.addIssue({ code: 'custom', path: ['SMTP_PASSWORD'], message: 'required when SMTP_USER is set' });
    }
  })
  .transform(
    (env): AppConfig => ({
      logLevel: env.LOG_LEVEL,
      startup: {
        retryAttempts: env.STARTUP_RETRY_ATTEMPTS,
        retryDelayMs: env.STARTUP_RETRY_DELAY_MS,
        shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
        pidFile: env.PID_FILE,
      },
      api: {
        port: env.PORT,
        listenHost: env.LISTEN_HOST || (env.API_SECRET === SAMPLE_SECRET ? LOOPBACK : ''),
        trustProxyHops: env.TRUST_PROXY_HOPS,
        publicUrl: noTrailingSlash(env.PUBLIC_URL ?? `http://localhost:${env.PORT}`),
        bodyLimit: env.API_BODY_LIMIT,
        adminSecret: env.API_SECRET,
        requestLog: { enabled: env.API_LOG_REQUESTS, skipPaths: env.API_LOG_SKIP },
        maxBatchEvents: env.INGEST_MAX_BATCH,
        ingestMaxRequestsPerMin: env.INGEST_MAX_REQUESTS_PER_MIN,
        projectCacheSec: env.PROJECT_CACHE_SEC,
        unknownProjectCacheMax: env.UNKNOWN_PROJECT_CACHE_MAX,
      },
      dashboard: {
        user: env.DASHBOARD_USER,
        password: env.DASHBOARD_PASSWORD || env.API_SECRET,
        loginRequired: env.APP_LOGIN,
        loginMaxFailures: env.LOGIN_MAX_FAILURES,
        loginWindowSec: env.LOGIN_WINDOW_SEC,
        loginFailedDelayMs: env.LOGIN_FAILED_DELAY_MS,
        sessionTtlHours: env.SESSION_TTL_HOURS,
        pageSize: env.DASHBOARD_PAGE_SIZE,
        eventsPerIssue: env.DASHBOARD_EVENTS_PER_ISSUE,
        refreshSec: env.DASHBOARD_REFRESH_SEC,
      },
      events: {
        maxMessageChars: env.EVENT_MAX_MESSAGE_CHARS,
        maxStackChars: env.EVENT_MAX_STACK_CHARS,
        maxTags: env.EVENT_MAX_TAGS,
        fingerprintFrames: env.FINGERPRINT_FRAMES,
      },
      couch: {
        url: noTrailingSlash(env.COUCHDB_URL),
        publicUrl: noTrailingSlash(env.COUCHDB_PUBLIC_URL ?? env.COUCHDB_URL),
        user: env.COUCHDB_USER,
        password: env.COUCHDB_PASSWORD,
        db: env.COUCHDB_DB,
        timeoutMs: env.COUCHDB_TIMEOUT_MS,
        retryLimit: env.COUCHDB_RETRY_LIMIT,
      },
      queue: {
        databaseUrl: env.DATABASE_URL,
        schema: env.PGBOSS_SCHEMA,
        pollingIntervalSec: env.QUEUE_POLL_INTERVAL_SEC,
        archiveDays: env.JOB_ARCHIVE_DAYS,
        ingest: {
          name: env.INGEST_QUEUE,
          concurrency: env.INGEST_CONCURRENCY,
          retryLimit: env.INGEST_RETRY_LIMIT,
          retryDelaySec: env.INGEST_RETRY_DELAY_SEC,
          retryBackoff: env.INGEST_RETRY_BACKOFF,
          expireInSeconds: env.INGEST_EXPIRE_SEC,
        },
        notify: {
          name: env.NOTIFY_QUEUE,
          concurrency: env.NOTIFY_CONCURRENCY,
          retryLimit: env.NOTIFY_RETRY_LIMIT,
          retryDelaySec: env.NOTIFY_RETRY_DELAY_SEC,
          retryBackoff: env.NOTIFY_RETRY_BACKOFF,
          expireInSeconds: env.NOTIFY_EXPIRE_SEC,
        },
      },
      mail: {
        defaults: {
          transport: env.MAIL_TRANSPORT,
          http: { url: env.MAIL_HTTP_URL ?? '', password: env.MAIL_HTTP_PASSWORD, bodyFormat: env.MAIL_HTTP_BODY, sender: env.MAIL_HTTP_SENDER },
          smtp: {
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_SECURE,
            user: env.SMTP_USER,
            password: env.SMTP_PASSWORD,
            from: env.MAIL_FROM,
          },
        },
        subjectPrefix: env.MAIL_SUBJECT_PREFIX,
        recipients: env.MAIL_TO,
        httpTimeoutMs: env.MAIL_HTTP_TIMEOUT_MS,
        smtpTimeoutMs: env.SMTP_TIMEOUT_MS,
        uiUrl: env.MAIL_UI_URL ? noTrailingSlash(env.MAIL_UI_URL) : '',
      },
      // relative to the working directory (repo root in dev, /app in the image)
      sites: { webDir: resolve(env.WEB_DIST_DIR), landingDir: resolve(env.LANDING_DIST_DIR) },
    }),
  );
