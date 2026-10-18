import { Router } from 'express';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { EventRepository } from '../issues/event-repository.ts';
import type { IssueRepository } from '../issues/issue-repository.ts';
import type { IssueDoc } from '../issues/issues.models.ts';
import type { ProjectInputValidator } from '../projects/project-input.validator.ts';
import type { ProjectKeyVerifier } from '../projects/project-key-verifier.ts';
import type { ProjectRepository } from '../projects/project-repository.ts';
import { Dsn } from '../projects/dsn.ts';
import type { Project } from '../projects/projects.models.ts';
import type { AuthGuard } from './auth-guard.ts';
import type { Controller } from './api.models.ts';
import { HttpError } from './http-error.ts';

/**
 * Admin JSON API (Bearer API_SECRET): projects and their issues.
 *   POST /api/projects · GET /api/projects · GET|PATCH /api/projects/:slug · POST /api/projects/:slug/rotate-key
 *   GET /api/projects/:slug/issues · GET /api/issues/:id
 */
@injectable()
export class AdminController implements Controller {
  public readonly basePath = '/api';

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.AuthGuard) private readonly guard: AuthGuard,
    @inject(TYPES.ProjectRepository) private readonly projects: ProjectRepository,
    @inject(TYPES.ProjectInputValidator) private readonly validator: ProjectInputValidator,
    @inject(TYPES.ProjectKeyVerifier) private readonly keys: ProjectKeyVerifier,
    @inject(TYPES.IssueRepository) private readonly issues: IssueRepository,
    @inject(TYPES.EventRepository) private readonly events: EventRepository,
  ) {}

  public router(): Router {
    const r = Router();
    r.use(this.guard.bearer());

    r.post('/projects', async (req, res) => {
      const input = this.validator.parseCreate(req.body);
      const project = await this.projects.create(input);
      if (!project) throw new HttpError(409, `Project "${input.slug}" already exists`);
      this.keys.remember(project);
      res.status(201).json(this.withDsn(project));
    });

    r.get('/projects', async (_req, res) => {
      res.json((await this.projects.list()).map((p) => this.withDsn(p)));
    });

    r.get('/projects/:slug', async (req, res) => {
      res.json(this.withDsn(await this.requireProject(req.params.slug)));
    });

    r.patch('/projects/:slug', async (req, res) => {
      const input = this.validator.parseUpdate(req.body);
      const project = await this.projects.update(req.params.slug, input);
      if (!project) throw new HttpError(404, 'Project not found');
      this.keys.remember(project);
      res.json(this.withDsn(project));
    });

    r.post('/projects/:slug/rotate-key', async (req, res) => {
      const project = await this.projects.rotateKey(req.params.slug);
      if (!project) throw new HttpError(404, 'Project not found');
      this.keys.remember(project);
      res.json(this.withDsn(project));
    });

    r.get('/projects/:slug/issues', async (req, res) => {
      const project = await this.requireProject(req.params.slug);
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

    return r;
  }

  private withDsn(project: Project): Project & { dsn: string } {
    return { ...project, dsn: Dsn.forProject(this.config.api.publicUrl, project) };
  }

  private async requireProject(slug: string): Promise<Project> {
    const project = await this.projects.get(slug);
    if (!project) throw new HttpError(404, 'Project not found');
    return project;
  }

  private static issueBody(issue: IssueDoc): Omit<IssueDoc, '_id' | '_rev' | 'type'> {
    const { _id, _rev, type, ...rest } = issue;
    return rest;
  }
}
