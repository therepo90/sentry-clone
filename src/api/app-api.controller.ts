import { Router } from 'express';
import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.ts';
import type { DashboardService } from '../dashboard/dashboard-service.ts';
import { ISSUE_SORTS, type IssueQuery } from '../dashboard/dashboard.models.ts';
import { EVENT_LEVELS } from '../issues/issues.models.ts';
import type { AuthGuard } from './auth-guard.ts';
import type { Controller } from './api.models.ts';
import { HttpError } from './http-error.ts';

/**
 * JSON for the app (web/, Svelte) - behind the same Basic auth as the app itself, under /app so the browser
 * reuses the credentials it already has for /app.
 */
@injectable()
export class AppApiController implements Controller {
  public readonly basePath = '/app/api';
  private static readonly MAX_QUERY = 200;

  public constructor(
    @inject(TYPES.AuthGuard) private readonly guard: AuthGuard,
    @inject(TYPES.DashboardService) private readonly service: DashboardService,
  ) {}

  public router(): Router {
    const r = Router();
    r.use(this.guard.basic());
    r.use((_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    });

    r.get('/session', async (_req, res) => {
      res.json(await this.service.session());
    });

    r.get('/overview', async (_req, res) => {
      res.json(await this.service.overview());
    });

    r.get('/projects/:slug/issues', async (req, res) => {
      const data = await this.service.project(req.params.slug, AppApiController.issueQuery(req.query));
      if (!data) throw new HttpError(404, 'Project not found');
      res.json(data);
    });

    r.get('/issues/:id', async (req, res) => {
      const event = typeof req.query.event === 'string' ? req.query.event : null;
      const data = await this.service.issue(req.params.id, event);
      if (!data) throw new HttpError(404, 'Issue not found');
      res.json(data);
    });

    r.get('/queue', async (_req, res) => {
      res.json(await this.service.queue());
    });

    // never fall through to the app's index.html
    r.use((_req, _res, next) => next(new HttpError(404, 'Not found')));
    return r;
  }

  /** ?q=&level=&sort=&page= with safe fallbacks (never fails on a bad value). */
  private static issueQuery(query: Record<string, unknown>): IssueQuery {
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const level = str(query.level);
    const sort = str(query.sort);
    const page = Number.parseInt(str(query.page), 10);
    return {
      q: str(query.q).slice(0, AppApiController.MAX_QUERY),
      level: (EVENT_LEVELS as readonly string[]).includes(level) ? (level as IssueQuery['level']) : '',
      sort: (ISSUE_SORTS as readonly string[]).includes(sort) ? (sort as IssueQuery['sort']) : 'last',
      page: Number.isFinite(page) && page > 0 ? page : 1,
    };
  }
}
