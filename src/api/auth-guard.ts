import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { inject, injectable } from 'inversify';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';

/**
 * Admin API (/api/projects...): `Authorization: Bearer <API_SECRET>`.
 * The app (/app/api): unless APP_LOGIN=false, a session cookie set by the login form, or HTTP Basic auth
 * (scripts, curl) with DASHBOARD_USER / DASHBOARD_PASSWORD (default password = API_SECRET).
 *
 * The session is a signed cookie `<expiresAtMs>.<hmac>`; the key is derived from the credentials, so changing the
 * password (or API_SECRET) logs everybody out. No WWW-Authenticate header on /app/api: the app shows its own login
 * form instead of the browser's prompt.
 */
@injectable()
export class AuthGuard {
  public static readonly COOKIE = 'lighty_session';
  private static readonly HMAC_CONTEXT = 'lighty-errors session v1';
  private readonly sessionKey: Buffer;

  public constructor(@inject(TYPES.Config) private readonly config: AppConfig) {
    const d = config.dashboard;
    this.sessionKey = createHmac('sha256', config.api.adminSecret).update(`${AuthGuard.HMAC_CONTEXT}\n${d.user}\n${d.password}`).digest();
  }

  public bearer(): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
      if (this.hasBearer(req)) return next();
      res.status(401).json({ error: 'Unauthorized: send Authorization: Bearer <API_SECRET>' });
    };
  }

  /** APP_LOGIN=false: everyone. Otherwise session cookie or Basic auth; 401 JSON for the rest. */
  public app(): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
      if (this.isAppUser(req)) return next();
      res.status(401).json({ error: 'Login required' });
    };
  }

  /** People with access to the app, and scripts with API_SECRET (monitoring): /metrics. */
  public appOrBearer(): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
      if (this.hasBearer(req) || this.isAppUser(req)) return next();
      res.status(401).json({ error: 'Unauthorized: log in to the app or send Authorization: Bearer <API_SECRET>' });
    };
  }

  /** Checks user and password (both compared in constant time, both always evaluated). */
  public checkCredentials(user: string, password: string): boolean {
    const userOk = AuthGuard.same(user, this.config.dashboard.user);
    const passwordOk = AuthGuard.same(password, this.config.dashboard.password);
    return userOk && passwordOk;
  }

  public setSessionCookie(res: Response): void {
    const ttlMs = this.config.dashboard.sessionTtlHours * 3_600_000;
    const expires = Date.now() + ttlMs;
    res.cookie(AuthGuard.COOKIE, `${expires}.${this.sign(expires)}`, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.api.publicUrl.startsWith('https://'),
      path: '/',
      maxAge: ttlMs,
    });
  }

  public clearSessionCookie(res: Response): void {
    res.clearCookie(AuthGuard.COOKIE, { path: '/' });
  }

  private isAppUser(req: Request): boolean {
    return !this.config.dashboard.loginRequired || this.hasSession(req) || this.hasBasic(req);
  }

  private hasBearer(req: Request): boolean {
    const [scheme, value = ''] = (req.headers.authorization ?? '').split(' ', 2);
    return scheme?.toLowerCase() === 'bearer' && AuthGuard.same(value.trim(), this.config.api.adminSecret);
  }

  private hasSession(req: Request): boolean {
    const raw = AuthGuard.cookie(req, AuthGuard.COOKIE);
    if (!raw) return false;
    const dot = raw.indexOf('.');
    const expires = Number(raw.slice(0, dot));
    if (dot <= 0 || !Number.isSafeInteger(expires) || expires < Date.now()) return false;
    return AuthGuard.same(raw.slice(dot + 1), this.sign(expires));
  }

  private hasBasic(req: Request): boolean {
    const [scheme, value = ''] = (req.headers.authorization ?? '').split(' ', 2);
    if (scheme?.toLowerCase() !== 'basic') return false;
    const decoded = Buffer.from(value, 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    return sep >= 0 && this.checkCredentials(decoded.slice(0, sep), decoded.slice(sep + 1));
  }

  private sign(expires: number): string {
    return createHmac('sha256', this.sessionKey).update(String(expires)).digest('base64url');
  }

  private static cookie(req: Request, name: string): string | null {
    for (const part of (req.headers.cookie ?? '').split(';')) {
      const eq = part.indexOf('=');
      if (eq > 0 && part.slice(0, eq).trim() === name) {
        try {
          return decodeURIComponent(part.slice(eq + 1).trim());
        } catch {
          return null;
        }
      }
    }
    return null;
  }

  /** Constant-time comparison so a secret cannot be guessed byte by byte from response timings. */
  public static same(given: string, expected: string): boolean {
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
