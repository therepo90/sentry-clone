import { inject, injectable } from 'inversify';
import { HttpError } from '../api/http-error.ts';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import { Dsn } from './dsn.ts';
import type { ProjectKeyVerifier } from './project-key-verifier.ts';
import type { ProjectRepository } from './project-repository.ts';
import type { CreateProjectInput, Project, ProjectChanges, ProjectView, UpdateProjectInput } from './projects.models.ts';

/** Project use cases shared by the admin API and the app: create, change, rotate the key, show without secrets. */
@injectable()
export class ProjectService {
  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.ProjectRepository) private readonly projects: ProjectRepository,
    @inject(TYPES.ProjectKeyVerifier) private readonly keys: ProjectKeyVerifier,
  ) {}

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

  public view(project: Project): ProjectView {
    return { ...project, dsn: Dsn.forProject(this.config.api.publicUrl, project) };
  }
}
