import { Router } from 'express';
import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.ts';
import type { DashboardService } from '../dashboard/dashboard-service.ts';
import type { DashboardView } from '../dashboard/dashboard-view.ts';
import type { AuthGuard } from './auth-guard.ts';
import type { Controller } from './api.models.ts';
import { HttpError } from './http-error.ts';

/** /dashboard — server-rendered HTML pages behind HTTP Basic auth. */
@injectable()
export class DashboardController implements Controller {
  public readonly basePath = '/dashboard';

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
      const data = await this.service.project(req.params.slug);
      if (!data) throw new HttpError(404, 'Project not found');
      res.type('html').send(this.view.project(data));
    });

    r.get('/issues/:id', async (req, res) => {
      const data = await this.service.issue(req.params.id);
      if (!data) throw new HttpError(404, 'Issue not found');
      res.type('html').send(this.view.issue(data));
    });

    r.get('/queue', async (_req, res) => {
      res.type('html').send(this.view.queue(await this.service.queue()));
    });

    return r;
  }
}
