import { inject, injectable } from 'inversify';
import { v4 as uuidv4, validate as isUuid } from 'uuid';
import { z } from 'zod';
import { HttpError } from '../api/http-error.ts';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import { EVENT_LEVELS, LOG_LEVELS, type ReportedEvent } from '../issues/issues.models.ts';
import type { EventCheck } from './ingest.models.ts';

/**
 * Validates a reported event (POST body) and fills defaults. Long texts are truncated instead of
 * rejected, so a client never loses an error report just because the stack trace is huge.
 */
@injectable()
export class EventValidator {
  private static readonly MAX_TYPE = 200;
  private static readonly MAX_SHORT = 200;
  private static readonly MAX_KEY = 64;
  private static readonly MAX_URL = 2_000;
  private static readonly MAX_FINGERPRINT_PARTS = 10;
  private static readonly MAX_LOGS = 200;
  private static readonly MAX_LOG_MESSAGE = 2_000;

  private readonly schema;

  public constructor(@inject(TYPES.Config) config: AppConfig) {
    const limits = config.events;
    const text = (max: number) => z.string().transform((s) => (s.length > max ? s.slice(0, max) : s));
    const short = text(EventValidator.MAX_SHORT);
    const stringMap = z.record(z.string().min(1).max(EventValidator.MAX_KEY), short);

    this.schema = z
      .object({
        app: z
          .string({ error: 'required: the name of the application that reports, e.g. Lighty.init({ dsn, app: "shop-api" })' })
          .trim()
          .min(1)
          .max(EventValidator.MAX_KEY),
        eventId: z.string().refine((v) => isUuid(v), 'must be a UUID').optional(),
        timestamp: z.iso.datetime({ offset: true }).optional(),
        level: z.enum(EVENT_LEVELS).default('error'),
        message: text(limits.maxMessageChars).optional(),
        exception: z
          .object({
            type: z.string().trim().min(1).max(EventValidator.MAX_TYPE),
            value: text(limits.maxMessageChars).default(''),
            stacktrace: text(limits.maxStackChars).default(''),
          })
          .optional(),
        fingerprint: z.array(z.string().min(1).max(EventValidator.MAX_SHORT)).max(EventValidator.MAX_FINGERPRINT_PARTS).optional(),
        environment: short.optional(),
        release: short.optional(),
        serverName: short.optional(),
        tags: stringMap
          .refine((t) => Object.keys(t).length <= limits.maxTags, `at most ${limits.maxTags} tags`)
          .optional(),
        user: stringMap.optional(),
        extra: z.record(z.string(), z.unknown()).optional(),
        request: z
          .object({ method: short.default(''), url: text(EventValidator.MAX_URL).default('') })
          .optional(),
        // the client's log before the event; unknown levels become "log", the newest lines are kept
        logs: z
          .array(
            z.object({
              timestamp: z.iso.datetime({ offset: true }).catch(() => new Date(0).toISOString()),
              level: z.enum(LOG_LEVELS).catch('log'),
              message: z.coerce.string().transform((s) => (s.length > EventValidator.MAX_LOG_MESSAGE ? s.slice(0, EventValidator.MAX_LOG_MESSAGE) : s)),
              data: z.record(z.string(), z.unknown()).optional(),
            }),
          )
          .transform((l) => l.slice(-EventValidator.MAX_LOGS))
          .optional(),
      })
      .refine((e) => Boolean(e.message?.trim()) || e.exception !== undefined, {
        message: 'either "message" or "exception" is required',
      });
  }

  /** Throws HttpError(400) with the zod issues. */
  public parse(body: unknown, receivedAt: string): ReportedEvent {
    const result = this.check(body, receivedAt);
    if (!result.ok) throw new HttpError(400, 'Invalid event', result.errors);
    return result.event;
  }

  /** Like parse, without throwing (used for batches: one bad event must not reject the others). */
  public check(body: unknown, receivedAt: string): EventCheck {
    const parsed = this.schema.safeParse(body ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.') || '(root)', message: i.message })),
      };
    }
    const e = parsed.data;
    return {
      ok: true,
      event: {
        eventId: (e.eventId ?? uuidv4()).toLowerCase(),
        app: e.app,
        timestamp: e.timestamp ? new Date(e.timestamp).toISOString() : receivedAt,
        level: e.level,
        message: e.message ?? '',
        exception: e.exception ?? null,
        fingerprint: e.fingerprint ?? [],
        environment: e.environment ?? '',
        release: e.release ?? '',
        serverName: e.serverName ?? '',
        tags: e.tags ?? {},
        extra: e.extra ?? {},
        user: e.user ?? {},
        request: e.request ?? null,
        logs: (e.logs ?? []).map((l) => ({ ...l, timestamp: new Date(l.timestamp).toISOString() })),
      },
    };
  }
}
