import express, { Router, type Response } from 'express';
import { inject, injectable } from 'inversify';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import type { AuthGuard } from './auth-guard.ts';
import type { Controller } from './api.models.ts';

/**
 * The built front-ends:
 *   /app/*  the app (web/dist, Svelte SPA) behind Basic auth; unknown paths get index.html (client-side routes)
 *   /*      the landing page and pricing (landing/dist, Astro, static, public)
 * Missing builds answer with a hint instead of failing, so the API also works without them.
 */
@injectable()
export class StaticSitesController implements Controller {
  public readonly basePath = '/';
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.AuthGuard) private readonly guard: AuthGuard,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'sites' });
  }

  public router(): Router {
    const r = Router();
    const { webDir, landingDir } = this.config.sites;
    const webIndex = join(webDir, 'index.html');
    const hasWeb = existsSync(webIndex);
    const hasLanding = existsSync(join(landingDir, 'index.html'));
    this.logger.info('front-ends', { app: hasWeb ? webDir : 'not built (npm run build)', landing: hasLanding ? landingDir : 'not built (npm run build)' });

    r.get('/dashboard{/*rest}', (_req, res) => res.redirect(301, '/app/'));

    r.use('/app', this.guard.basic());
    if (hasWeb) {
      // hashed file names under assets/ never change -> cache for long; index.html must always be fresh
      r.use('/app', express.static(webDir, { index: false, setHeaders: (res, path) => StaticSitesController.cacheHeaders(res, path) }));
    }
    r.get(['/app', '/app/{*rest}'], (_req, res) => {
      if (!hasWeb) return StaticSitesController.notBuilt(res, 'app (web/)');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(webIndex);
    });

    if (hasLanding) {
      r.use(express.static(landingDir, { extensions: ['html'], setHeaders: (res, path) => StaticSitesController.cacheHeaders(res, path) }));
    } else {
      r.get('/', (_req, res) => res.redirect('/app/'));
    }
    return r;
  }

  private static cacheHeaders(res: Response, path: string): void {
    const hashed = /[\\/](assets|_astro)[\\/]/.test(path);
    res.setHeader('Cache-Control', hashed ? `public, max-age=31536000, immutable` : 'no-cache');
  }

  private static notBuilt(res: Response, what: string): void {
    res
      .status(503)
      .type('text/plain')
      .send(`The ${what} is not built. Run "npm run build" (or "npm run dev:web" for development).`);
  }
}
