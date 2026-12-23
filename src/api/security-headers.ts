import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';

/**
 * Security headers of every answer (helmet). The app shows texts sent by strangers (errors), so the policy allows
 * scripts from this server only: even a missed escape could not run code. Inline styles are allowed because Svelte
 * and Astro write them; fonts come from Google Fonts.
 */
@injectable()
export class SecurityHeaders {
  private static readonly FONT_CSS = 'https://fonts.googleapis.com';
  private static readonly FONT_FILES = 'https://fonts.gstatic.com';

  public constructor(@inject(TYPES.Config) private readonly config: AppConfig) {}

  public middleware(): RequestHandler {
    // over plain http (localhost) HSTS and upgrade-insecure-requests would only break links
    const https = this.config.api.publicUrl.startsWith('https://');
    return helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          scriptSrcAttr: ["'none'"],
          styleSrc: ["'self'", "'unsafe-inline'", SecurityHeaders.FONT_CSS],
          fontSrc: ["'self'", SecurityHeaders.FONT_FILES],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          ...(https ? { upgradeInsecureRequests: [] } : {}),
        },
      },
      strictTransportSecurity: https,
    });
  }
}
