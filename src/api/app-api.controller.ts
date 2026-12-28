import { Router, type NextFunction, type Request, type Response } from 'express';
import { inject, injectable } from 'inversify';
import { z } from 'zod';
import { TYPES } from '../di/types.ts';
import type { DashboardService } from '../dashboard/dashboard-service.ts';
import { BULK_ACTIONS, BULK_LIMIT, ISSUE_SORTS, ISSUE_STATUS_FILTERS, type BulkRequest, type IssueQuery } from '../dashboard/dashboard.models.ts';
import type { IssueRepository } from '../issues/issue-repository.ts';
import { EVENT_LEVELS } from '../issues/issues.models.ts';
import type { MailInputValidator } from '../notify/mail-input.validator.ts';
import type { MailSettingsService } from '../notify/mail-settings.service.ts';
import type { ProjectInputValidator } from '../projects/project-input.validator.ts';
import type { ProjectService } from '../projects/project-service.ts';
import type { AppConfig } from '../config/config.models.ts';
import type { AuthGuard } from './auth-guard.ts';
import type { Controller } from './api.models.ts';
import { HttpError } from './http-error.ts';
import type { RateLimits } from './rate-limits.ts';

/**
 * JSON for the app (web/, Svelte). Login sets a session cookie; every other route needs it (or Basic auth for
 * scripts). Writes must be JSON (a cross-site form cannot send that without CORS, and the cookie is SameSite=Lax).
 */
@injectable()
export class AppApiController implements Controller {
  public readonly basePath = '/app/api';
  private static readonly MAX_QUERY = 200;
  private static readonly BULK_SCHEMA = z.strictObject({
    action: z.enum(BULK_ACTIONS),
    issueIds: z.array(z.string().min(1).max(64)).min(1).max(BULK_LIMIT),
  });
  private readonly loginSchema = z.object({ user: z.string().max(200), password: z.string().max(500) });

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.AuthGuard) private readonly guard: AuthGuard,
    @inject(TYPES.RateLimits) private readonly limits: RateLimits,
    @inject(TYPES.DashboardService) private readonly service: DashboardService,
    @inject(TYPES.ProjectService) private readonly projects: ProjectService,
    @inject(TYPES.ProjectInputValidator) private readonly projectInput: ProjectInputValidator,
    @inject(TYPES.MailSettingsService) private readonly mail: MailSettingsService,
    @inject(TYPES.MailInputValidator) private readonly mailInput: MailInputValidator,
    @inject(TYPES.IssueRepository) private readonly issues: IssueRepository,
  ) {}

  public router(): Router {
    const r = Router();
    r.use((_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    });
    r.use(AppApiController.jsonWrites);
    r.use(this.limits.failedLogins());

    // ---- login (open)
    r.post('/login', async (req, res) => {
      const parsed = this.loginSchema.safeParse(req.body ?? {});
      if (!parsed.success || !this.guard.checkCredentials(parsed.data.user, parsed.data.password)) {
        await new Promise((resolve) => setTimeout(resolve, this.config.dashboard.loginFailedDelayMs));
        throw new HttpError(401, 'Wrong user or password');
      }
      this.guard.setSessionCookie(res);
      res.status(204).end();
    });

    r.post('/logout', (_req, res) => {
      this.guard.clearSessionCookie(res);
      res.status(204).end();
    });

    // ---- everything else needs a login
    r.use(this.guard.app());

    r.get('/session', async (_req, res) => {
      res.json(await this.service.session());
    });

    r.get('/overview', async (_req, res) => {
      res.json(await this.service.overview());
    });

    r.post('/projects', async (req, res) => {
      res.status(201).json(await this.projects.create(this.projectInput.parseCreate(req.body)));
    });

    r.get('/projects/:slug', async (req, res) => {
      res.json(this.projects.view(await this.projects.require(req.params.slug)));
    });

    r.patch('/projects/:slug', async (req, res) => {
      res.json(await this.projects.update(req.params.slug, this.projectInput.parseUpdate(req.body)));
    });

    r.delete('/projects/:slug', async (req, res) => {
      res.json(await this.projects.delete(req.params.slug));
    });

    r.post('/projects/:slug/rotate-key', async (req, res) => {
      res.json(await this.projects.rotateKey(req.params.slug));
    });

    r.get('/projects/:slug/issues', async (req, res) => {
      const data = await this.service.project(req.params.slug, AppApiController.issueQuery(req.query));
      if (!data) throw new HttpError(404, 'Project not found');
      res.json(data);
    });

    r.get('/issues', async (req, res) => {
      res.json(await this.service.issueList(null, AppApiController.issueQuery(req.query)));
    });

    r.post('/issues/bulk', async (req, res) => {
      res.json(await this.service.bulk(AppApiController.bulkRequest(req.body)));
    });

    r.get('/issues/:id', async (req, res) => {
      const event = typeof req.query.event === 'string' ? req.query.event : null;
      const data = await this.service.issue(req.params.id, event);
      if (!data) throw new HttpError(404, 'Issue not found');
      res.json(data);
    });

    for (const [action, status] of [['resolve', 'resolved'], ['reopen', 'unresolved']] as const) {
      r.post(`/issues/:id/${action}`, async (req, res) => {
        if (!(await this.issues.setStatus(req.params.id, status))) throw new HttpError(404, 'Issue not found');
        const data = await this.service.issue(req.params.id, null);
        res.json(data);
      });
    }

    r.get('/settings/mail', async (_req, res) => {
      res.json(await this.mail.view());
    });

    r.put('/settings/mail', async (req, res) => {
      res.json(await this.mail.save(this.mailInput.parseSettings(req.body)));
    });

    r.post('/settings/mail/test', async (req, res) => {
      const to = this.mailInput.parseTestRecipient(req.body);
      res.json(await this.mail.sendTest(to));
    });

    r.get('/queue', async (_req, res) => {
      res.json(await this.service.queue());
    });

    // never fall through to the app's index.html
    r.use((_req, _res, next) => next(new HttpError(404, 'Not found')));
    return r;
  }

  /** POST/PUT/PATCH must send JSON (or nothing). */
  private static jsonWrites(req: Request, _res: Response, next: NextFunction): void {
    const hasBody = Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding'] !== undefined;
    if (req.method !== 'GET' && req.method !== 'HEAD' && hasBody && !req.is('application/json')) {
      next(new HttpError(415, 'Send JSON (Content-Type: application/json)'));
      return;
    }
    next();
  }

  private static bulkRequest(body: unknown): BulkRequest {
    const parsed = AppApiController.BULK_SCHEMA.safeParse(body);
    if (parsed.success) return parsed.data;
    throw new HttpError(400, 'Invalid request body', parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.') || '(root)', message: i.message })));
  }

  /** ?q=&app=&level=&status=&sort=&page= with safe fallbacks (never fails on a bad value). */
  private static issueQuery(query: Record<string, unknown>): IssueQuery {
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const level = str(query.level);
    const sort = str(query.sort);
    const status = str(query.status);
    const page = Number.parseInt(str(query.page), 10);
    return {
      q: str(query.q).slice(0, AppApiController.MAX_QUERY),
      app: str(query.app).slice(0, AppApiController.MAX_QUERY),
      level: (EVENT_LEVELS as readonly string[]).includes(level) ? (level as IssueQuery['level']) : '',
      status: (ISSUE_STATUS_FILTERS as readonly string[]).includes(status) ? (status as IssueQuery['status']) : 'unresolved',
      sort: (ISSUE_SORTS as readonly string[]).includes(sort) ? (sort as IssueQuery['sort']) : 'last',
      page: Number.isFinite(page) && page > 0 ? page : 1,
    };
  }
}
