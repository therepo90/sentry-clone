import { inject, injectable } from 'inversify';
import { HttpError } from '../api/http-error.ts';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { EventRepository } from '../issues/event-repository.ts';
import type { IssueRepository } from '../issues/issue-repository.ts';
import type { Logger } from '../logging/logger.ts';
import { Dsn } from './dsn.ts';
import type { ProjectKeyVerifier } from './project-key-verifier.ts';
import type { ProjectRepository } from './project-repository.ts';
import type { CreateProjectInput, DeletedProject, Project, ProjectChanges, ProjectView, UpdateProjectInput } from './projects.models.ts';

/** Project use cases shared by the admin API and the app: create, change, rotate the key, delete, show without secrets. */
@injectable()
export class ProjectService {
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.ProjectRepository) private readonly projects: ProjectRepository,
    @inject(TYPES.ProjectKeyVerifier) private readonly keys: ProjectKeyVerifier,
    @inject(TYPES.IssueRepository) private readonly issues: IssueRepository,
    @inject(TYPES.EventRepository) private readonly events: EventRepository,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'projects' });
  }

  /** 409 when the slug is taken. */
  public async create(input: CreateProjectInput): Promise<ProjectView> {
    const project = await this.projects.create(input);
    if (!project) throw new HttpError(409, `Project "${input.slug}" already exists`);
    this.keys.remember(project);
    return this.view(project);
  }

  public async require(slug: string): Promise<Project> {
    const project = await this.projects.get(slug);
    if (!project) throw new HttpError(404, 'Project not found');
    return project;
  }

  public async list(): Promise<ProjectView[]> {
    return (await this.projects.list()).map((p) => this.view(p));
  }

  public async update(slug: string, input: UpdateProjectInput): Promise<ProjectView> {
    const changes: ProjectChanges = { name: input.name };
    const project = await this.projects.update(slug, changes);
    if (!project) throw new HttpError(404, 'Project not found');
    this.keys.remember(project);
    return this.view(project);
  }

  public async rotateKey(slug: string): Promise<ProjectView> {
    const project = await this.projects.rotateKey(slug);
    if (!project) throw new HttpError(404, 'Project not found');
    this.keys.remember(project);
    return this.view(project);
  }

  /**
   * Delete a project with its issues and events, for good. The project itself goes last: when something fails on the
   * way it is still on the list and can be deleted again.
   */
  public async delete(slug: string): Promise<DeletedProject> {
    await this.require(slug);
    const deleted = await this.keys.whileClosed(slug, async () => {
      const issues = await this.issues.deleteForProject(slug);
      const events = await this.events.deleteForProject(slug);
      await this.projects.delete(slug);
      return { slug, issues, events };
    });
    this.logger.info('project deleted', { ...deleted });
    return deleted;
  }

  public view(project: Project): ProjectView {
    return { ...project, dsn: Dsn.forProject(this.config.api.publicUrl, project) };
  }
}
