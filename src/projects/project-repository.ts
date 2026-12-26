import { inject, injectable } from 'inversify';
import { randomBytes } from 'node:crypto';
import { TYPES } from '../di/types.ts';
import type { CouchClient } from '../storage/couch-client.ts';
import type { CreateProjectInput, Project, ProjectChanges, ProjectDoc } from './projects.models.ts';

/** Projects in CouchDB (`project:<slug>`). */
@injectable()
export class ProjectRepository {
  public static readonly PREFIX = 'project:';
  private static readonly KEY_BYTES = 24;
  private static readonly LIST_LIMIT = 10_000;

  public constructor(@inject(TYPES.CouchClient) private readonly couch: CouchClient) {}

  public static docId(slug: string): string {
    return `${ProjectRepository.PREFIX}${slug}`;
  }

  /** Returns null when a project with this slug already exists. */
  public async create(input: CreateProjectInput): Promise<Project | null> {
    const now = new Date().toISOString();
    const doc: ProjectDoc = {
      _id: ProjectRepository.docId(input.slug),
      type: 'project',
      slug: input.slug,
      name: input.name,
      key: ProjectRepository.newKey(),
      createdAt: now,
      updatedAt: now,
    };
    const outcome = await this.couch.create(doc);
    return outcome === 'created' ? ProjectRepository.toProject(doc) : null;
  }

  public async get(slug: string): Promise<Project | null> {
    const doc = await this.couch.get<ProjectDoc>(ProjectRepository.docId(slug));
    return doc && doc.type === 'project' ? ProjectRepository.toProject(doc) : null;
  }

  public async list(): Promise<Project[]> {
    const docs = await this.couch.listByPrefix<ProjectDoc>(ProjectRepository.PREFIX, ProjectRepository.LIST_LIMIT);
    return docs.filter((d) => d.type === 'project').map((d) => ProjectRepository.toProject(d));
  }

  public async update(slug: string, changes: ProjectChanges): Promise<Project | null> {
    const doc = await this.couch.update<ProjectDoc>(ProjectRepository.docId(slug), (current) => ({
      ...ProjectRepository.withoutLegacy(current),
      name: changes.name,
      updatedAt: new Date().toISOString(),
    }));
    return doc ? ProjectRepository.toProject(doc) : null;
  }

  public async rotateKey(slug: string): Promise<Project | null> {
    const doc = await this.couch.update<ProjectDoc>(ProjectRepository.docId(slug), (current) => ({
      ...ProjectRepository.withoutLegacy(current),
      key: ProjectRepository.newKey(),
      updatedAt: new Date().toISOString(),
    }));
    return doc ? ProjectRepository.toProject(doc) : null;
  }

  public async delete(slug: string): Promise<void> {
    await this.couch.deleteMany([ProjectRepository.docId(slug)]);
  }

  /** Before 0.2 projects had their own recipients and mail delivery (now global, Settings > E-mail): dropped on write. */
  private static withoutLegacy(doc: ProjectDoc): ProjectDoc {
    const { notifyEmails: _emails, mail: _mail, ...rest } = doc as ProjectDoc & { notifyEmails?: unknown; mail?: unknown };
    return rest;
  }

  private static newKey(): string {
    return randomBytes(ProjectRepository.KEY_BYTES).toString('hex');
  }

  private static toProject(doc: ProjectDoc): Project {
    return {
      slug: doc.slug,
      name: doc.name,
      key: doc.key,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
