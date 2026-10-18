import { Router } from 'express';
import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.ts';
import type { DashboardService } from '../dashboard/dashboard-service.ts';
import { ISSUE_SORTS, type IssueQuery } from '../dashboard/dashboard.models.ts';
import { EVENT_LEVELS } from '../issues/issues.models.ts';
import type { DashboardView } from '../dashboard/dashboard-view.ts';
import type { AuthGuard } from './auth-guard.ts';
import type { Controller } from './api.models.ts';
import { HttpError } from './http-error.ts';

/** /dashboard - server-rendered HTML pages behind HTTP Basic auth. */
@injectable()
export class DashboardController implements Controller {
  public readonly basePath = '/dashboard';
  private static readonly MAX_QUERY = 200;

  public constructor(
    @inject(TYPES.AuthGuard) private readonly guard: AuthGuard,
    @inject(TYPES.DashboardService) private readonly service: DashboardService,
    @inject(TYPES.DashboardView) private readonly view: DashboardView,
  ) {}

  public router(): Router {
    const r = Router();
    r.use(this.guard.basic());
    r.use((_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    });

    r.get('/', async (_req, res) => {
      res.type('html').send(this.view.overview(await this.service.overview()));
    });

    r.get('/projects/:slug', async (req, res) => {
      const data = await this.service.project(req.params.slug, DashboardController.issueQuery(req.query));
      if (!data) throw new HttpError(404, 'Project not found');
      res.type('html').send(this.view.project(data));
    });

    r.get('/issues/:id', async (req, res) => {
      const event = typeof req.query.event === 'string' ? req.query.event : null;
      const data = await this.service.issue(req.params.id, event);
      if (!data) throw new HttpError(404, 'Issue not found');
      res.type('html').send(this.view.issue(data));
    });

    r.get('/queue', async (_req, res) => {
      res.type('html').send(this.view.queue(await this.service.queue()));
    });

    return r;
  }

  /** ?q=&level=&sort=&page= with safe fallbacks (never fails on a bad value). */
  private static issueQuery(query: Record<string, unknown>): IssueQuery {
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const level = str(query.level);
    const sort = str(query.sort);
    const page = Number.parseInt(str(query.page), 10);
    return {
      q: str(query.q).slice(0, DashboardController.MAX_QUERY),
      level: (EVENT_LEVELS as readonly string[]).includes(level) ? (level as IssueQuery['level']) : '',
      sort: (ISSUE_SORTS as readonly string[]).includes(sort) ? (sort as IssueQuery['sort']) : 'last',
      page: Number.isFinite(page) && page > 0 ? page : 1,
    };
  }
}
