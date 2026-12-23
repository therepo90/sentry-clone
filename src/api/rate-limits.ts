import type { Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import { HttpError } from './http-error.ts';

/**
 * Request limits per visitor (IP address; TRUST_PROXY_HOPS decides whether X-Forwarded-For is believed). Counters
 * live in memory: there is one process, and a restart may reset them.
 */
@injectable()
export class RateLimits {
  private static readonly MINUTE_MS = 60_000;
  private failedLoginsHandler: RequestHandler | null = null;

  public constructor(@inject(TYPES.Config) private readonly config: AppConfig) {}

  /**
   * Blocks password guessing. One counter for every way to send a secret (login form, Basic, Bearer), so switching
   * between them gives no extra tries. Only failed attempts (401) count; requests without credentials never do.
   */
  public failedLogins(): RequestHandler {
    this.failedLoginsHandler ??= rateLimit({
      windowMs: this.config.dashboard.loginWindowSec * 1000,
      limit: this.config.dashboard.loginMaxFailures,
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req: Request) => !RateLimits.isAttempt(req),
      skipSuccessfulRequests: true,
      requestWasSuccessful: (_req: Request, res: Response) => res.statusCode !== 401,
      handler: (_req, _res, next) => next(new HttpError(429, 'Too many failed logins, try again later')),
    });
    return this.failedLoginsHandler;
  }

  /** Bounds how much one sender can put on the queue. The client library keeps events on 429 and retries. */
  public ingest(): RequestHandler {
    const limit = this.config.api.ingestMaxRequestsPerMin;
    if (limit === 0) return (_req, _res, next) => next();
    return rateLimit({
      windowMs: RateLimits.MINUTE_MS,
      limit,
      standardHeaders: true,
      legacyHeaders: false,
      handler: (_req, _res, next) => next(new HttpError(429, 'Too many requests, retry later')),
    });
  }

  private static isAttempt(req: Request): boolean {
    return req.headers.authorization !== undefined || (req.method === 'POST' && req.path === '/login');
  }
}
