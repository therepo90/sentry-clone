import { Router } from 'express';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { EventRepository } from '../issues/event-repository.ts';
import { IssueRepository } from '../issues/issue-repository.ts';
import type { IssueDoc } from '../issues/issues.models.ts';
import type { MailInputValidator } from '../notify/mail-input.validator.ts';
import type { MailSettingsService } from '../notify/mail-settings.service.ts';
import type { ProjectInputValidator } from '../projects/project-input.validator.ts';
import type { ProjectService } from '../projects/project-service.ts';
import type { AuthGuard } from './auth-guard.ts';
import type { Controller } from './api.models.ts';
import { HttpError } from './http-error.ts';
import type { RateLimits } from './rate-limits.ts';

/**
 * Admin JSON API for scripts (Bearer API_SECRET): projects and their issues. The app has the same actions under /app/api.
 *   POST /api/projects · GET /api/projects · GET|PATCH|DELETE /api/projects/:slug · POST /api/projects/:slug/rotate-key
 *   GET /api/projects/:slug/issues · GET /api/issues/:id · POST /api/issues/:id/resolve · POST /api/issues/:id/reopen
 *   GET|PUT /api/settings/mail (alert recipients, SMTP - the same as Settings > E-mail)
 */
@injectable()
export class AdminController implements Controller {
  public readonly basePath = '/api';

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.AuthGuard) private readonly guard: AuthGuard,
    @inject(TYPES.RateLimits) private readonly limits: RateLimits,
    @inject(TYPES.ProjectService) private readonly projects: ProjectService,
    @inject(TYPES.ProjectInputValidator) private readonly validator: ProjectInputValidator,
    @inject(TYPES.IssueRepository) private readonly issues: IssueRepository,
    @inject(TYPES.EventRepository) private readonly events: EventRepository,
    @inject(TYPES.MailSettingsService) private readonly mail: MailSettingsService,
    @inject(TYPES.MailInputValidator) private readonly mailInput: MailInputValidator,
  ) {}

  public router(): Router {
    const r = Router();
    r.use(this.limits.failedLogins(), this.guard.bearer());

    r.get('/settings/mail', async (_req, res) => {
      res.json(await this.mail.view());
    });

    r.put('/settings/mail', async (req, res) => {
      res.json(await this.mail.save(this.mailInput.parseSettings(req.body)));
    });

    r.post('/projects', async (req, res) => {
      res.status(201).json(await this.projects.create(this.validator.parseCreate(req.body)));
    });

    r.get('/projects', async (_req, res) => {
      res.json(await this.projects.list());
    });

    r.get('/projects/:slug', async (req, res) => {
      res.json(this.projects.view(await this.projects.require(req.params.slug)));
    });

    r.patch('/projects/:slug', async (req, res) => {
      res.json(await this.projects.update(req.params.slug, this.validator.parseUpdate(req.body)));
    });

    r.delete('/projects/:slug', async (req, res) => {
      res.json(await this.projects.delete(req.params.slug));
    });

    r.post('/projects/:slug/rotate-key', async (req, res) => {
      res.json(await this.projects.rotateKey(req.params.slug));
    });

    r.get('/projects/:slug/issues', async (req, res) => {
      const project = await this.projects.require(req.params.slug);
      const summaries = await this.issues.listForProject(project.slug);
      res.json(summaries.map(({ issue, stats }) => ({ ...AdminController.issueBody(issue), ...stats })));
    });

    r.get('/issues/:id', async (req, res) => {
      const issue = await this.issues.get(req.params.id);
      if (!issue) throw new HttpError(404, 'Issue not found');
      const [stats, events] = await Promise.all([
        this.issues.stats(issue.projectSlug, issue.issueId),
        this.events.latestForIssue(issue.issueId, this.config.dashboard.eventsPerIssue),
      ]);
      res.json({
        ...AdminController.issueBody(issue),
        ...(stats ?? { count: 0, firstSeen: null, lastSeen: null }),
        events: events.map(({ _id, _rev, type, ...e }) => e),
      });
    });

    for (const [action, status] of [['resolve', 'resolved'], ['reopen', 'unresolved']] as const) {
      r.post(`/issues/:id/${action}`, async (req, res) => {
        const issue = await this.issues.setStatus(req.params.id, status);
        if (!issue) throw new HttpError(404, 'Issue not found');
        res.json(AdminController.issueBody(issue));
      });
    }

    return r;
  }

  private static issueBody(issue: IssueDoc): Omit<IssueDoc, '_id' | '_rev' | 'type'> {
    const { _id, _rev, type, ...rest } = issue;
    return {
      ...rest,
      status: IssueRepository.statusOf(issue),
      resolvedAt: issue.resolvedAt ?? null,
      regressions: issue.regressions ?? 0,
      notification: IssueRepository.notificationOf(issue),
    };
  }
}
