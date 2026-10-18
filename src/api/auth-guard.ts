import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { inject, injectable } from 'inversify';
import { timingSafeEqual } from 'node:crypto';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';

/**
 * Admin API: `Authorization: Bearer <API_SECRET>` (401 otherwise).
 * Dashboard: HTTP Basic auth (DASHBOARD_USER / DASHBOARD_PASSWORD, default password = API_SECRET),
 * because it shows stack traces and project keys.
 */
@injectable()
export class AuthGuard {
  private static readonly REALM = 'lighty-errors';

  public constructor(@inject(TYPES.Config) private readonly config: AppConfig) {}

  public bearer(): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
      const [scheme, value = ''] = (req.headers.authorization ?? '').split(' ', 2);
      if (scheme?.toLowerCase() === 'bearer' && AuthGuard.same(value.trim(), this.config.api.adminSecret)) return next();
      res.status(401).json({ error: 'Unauthorized: send Authorization: Bearer <API_SECRET>' });
    };
  }

  public basic(): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
      const [scheme, value = ''] = (req.headers.authorization ?? '').split(' ', 2);
      if (scheme?.toLowerCase() === 'basic') {
        const decoded = Buffer.from(value, 'base64').toString('utf8');
        const sep = decoded.indexOf(':');
        const user = decoded.slice(0, sep);
        const password = decoded.slice(sep + 1);
        // evaluate both comparisons so timing does not reveal which one failed
        const userOk = AuthGuard.same(user, this.config.dashboard.user);
        const passwordOk = AuthGuard.same(password, this.config.dashboard.password);
        if (sep >= 0 && userOk && passwordOk) return next();
      }
      res.setHeader('WWW-Authenticate', `Basic realm="${AuthGuard.REALM}", charset="UTF-8"`);
      res.status(401).type('text/plain').send('Authentication required');
    };
  }

  /** Constant-time comparison so a secret cannot be guessed byte by byte from response timings. */
  public static same(given: string, expected: string): boolean {
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
