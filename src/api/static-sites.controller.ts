import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { inject, injectable } from 'inversify';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import type { Controller } from './api.models.ts';

/**
 * The built front-ends:
 *   /app/*  the app (web/dist, Svelte SPA); unknown paths get index.html (client-side routes). The shell is public -
 *           it holds no data; /app/api needs a login and the app shows its login form.
 *   /*      the landing page and pricing (landing/dist, Astro, static, public). Its HTML, sitemap.xml and robots.txt
 *           carry the placeholder SITE_PLACEHOLDER for absolute URLs (canonical, Open Graph, sitemap); it is
 *           replaced with PUBLIC_URL when served, so one build works on any domain.
 * Missing builds answer with a hint instead of failing, so the API also works without them.
 */
@injectable()
export class StaticSitesController implements Controller {
  public readonly basePath = '/';
  /** Written into the landing build by landing/astro.config.mjs (site). */
  public static readonly SITE_PLACEHOLDER = 'https://lighty-site.invalid';
  private static readonly TEXT_TYPES: Record<string, string> = { '.html': 'text/html', '.xml': 'application/xml', '.txt': 'text/plain' };
  private readonly logger: Logger;
  private readonly pages = new Map<string, string>();

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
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
      r.use((req, res, next) => this.landingText(req, res, next));
      r.use(express.static(landingDir, { extensions: ['html'], setHeaders: (res, path) => StaticSitesController.cacheHeaders(res, path) }));
    } else {
      r.get('/', (_req, res) => res.redirect('/app/'));
    }
    return r;
  }

  /** Landing HTML / sitemap / robots with PUBLIC_URL filled in (cached; the build does not change while running). */
  private landingText(req: Request, res: Response, next: NextFunction): void {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const file = this.landingFile(req.path);
    if (!file) return next();
    let body = this.pages.get(file);
    if (body === undefined) {
      body = readFileSync(file, 'utf8').replaceAll(StaticSitesController.SITE_PLACEHOLDER, this.config.api.publicUrl);
      this.pages.set(file, body);
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.type(StaticSitesController.TEXT_TYPES[extname(file)] ?? 'text/plain').send(body);
  }

  /** The .html/.xml/.txt file for a URL path, like express.static with extensions ['html'] would pick; null otherwise. */
  private landingFile(urlPath: string): string | null {
    let path: string;
    try {
      path = decodeURIComponent(urlPath);
    } catch {
      return null;
    }
    const root = resolve(this.config.sites.landingDir);
    const base = resolve(root, `.${path}`);
    if (base !== root && !base.startsWith(root + sep)) return null;
    // a directory without the trailing slash is left to express.static (it redirects to the canonical "dir/")
    const candidates = path.endsWith('/') ? [join(base, 'index.html')] : [base, `${base}.html`];
    for (const c of candidates) {
      if (!(extname(c) in StaticSitesController.TEXT_TYPES)) continue;
      try {
        if (statSync(c).isFile()) return c;
      } catch {
        // not there
      }
    }
    return null;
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
