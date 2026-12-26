import { inject, injectable } from 'inversify';
import { timingSafeEqual } from 'node:crypto';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import type { ProjectRepository } from './project-repository.ts';
import type { CachedProject, Project } from './projects.models.ts';

/**
 * Checks ingest keys. Projects are cached for PROJECT_CACHE_SEC so ingest does not hit CouchDB on every
 * event, and a stale entry is used when CouchDB is unreachable, so known projects keep reporting
 * (into the queue) during a CouchDB outage. Unknown names are remembered too (briefly, at most
 * UNKNOWN_PROJECT_CACHE_MAX), but never used as a fallback: during an outage they get 503 and the client retries.
 */
@injectable()
export class ProjectKeyVerifier {
  private readonly cache = new Map<string, CachedProject>();
  /** Unknown slug -> when CouchDB said so, oldest first. */
  private readonly unknown = new Map<string, number>();
  /** Projects being deleted: unknown at once, although CouchDB still has them. */
  private readonly closed = new Set<string>();
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.ProjectRepository) private readonly projects: ProjectRepository,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'project-keys' });
  }

  /** True when the project exists and the key matches. Throws only when CouchDB is down and nothing is cached. */
  public async verify(slug: string, key: string): Promise<boolean> {
    const project = await this.lookup(slug);
    return project !== null && ProjectKeyVerifier.sameSecret(project.key, key);
  }

  /** False for a deleted project. Throws only when CouchDB is down and nothing is cached. */
  public async exists(slug: string): Promise<boolean> {
    return (await this.lookup(slug)) !== null;
  }

  /** Runs `work` while the project takes no events. When it fails the project is open again. */
  public async whileClosed<T>(slug: string, work: () => Promise<T>): Promise<T> {
    this.closed.add(slug);
    try {
      const result = await work();
      this.rememberUnknown(slug);
      return result;
    } finally {
      this.closed.delete(slug);
    }
  }

  /**
   * Store the current version after a change through the admin API (new key valid at once, old one
   * rejected at once). Replacing instead of deleting keeps the stale fallback for CouchDB outages.
   */
  public remember(project: Project): void {
    this.unknown.delete(project.slug);
    this.cache.set(project.slug, { project, fetchedAt: Date.now() });
  }

  private async lookup(slug: string): Promise<Project | null> {
    if (this.closed.has(slug)) return null;
    const cached = this.cache.get(slug);
    if (cached && this.isFresh(cached.fetchedAt)) return cached.project;
    const unknownAt = this.unknown.get(slug);
    if (unknownAt !== undefined && this.isFresh(unknownAt)) return null;
    try {
      const project = await this.projects.get(slug);
      if (project) this.remember(project);
      else this.rememberUnknown(slug);
      return project;
    } catch (err) {
      if (!cached) throw err;
      this.logger.warn('couchdb unavailable, using cached project', { slug, err });
      return cached.project;
    }
  }

  private rememberUnknown(slug: string): void {
    this.cache.delete(slug);
    this.unknown.delete(slug); // re-inserted at the end: the newest
    this.unknown.set(slug, Date.now());
    const oldest = this.unknown.keys().next();
    if (this.unknown.size > this.config.api.unknownProjectCacheMax && !oldest.done) this.unknown.delete(oldest.value);
  }

  private isFresh(fetchedAt: number): boolean {
    return Date.now() - fetchedAt < this.config.api.projectCacheSec * 1000;
  }

  /** Constant-time comparison so a key cannot be guessed byte by byte from response timings. */
  private static sameSecret(expected: string, given: string): boolean {
    const a = Buffer.from(expected);
    const b = Buffer.from(given);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
