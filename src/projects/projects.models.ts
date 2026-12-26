import type { CouchDoc } from '../storage/couch.models.ts';

/** A project = one application that reports errors. Stored in CouchDB as `project:<slug>`. */
export interface ProjectDoc extends CouchDoc {
  type: 'project';
  slug: string;
  name: string;
  /** Ingest key: clients send it as `X-Project-Key` (or `Authorization: Bearer`). */
  key: string;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  slug: string;
  name: string;
  key: string;
  createdAt: string;
  updatedAt: string;
}

/** A project as sent over HTTP, with its DSN. Alert recipients are global (Settings > E-mail). */
export interface ProjectView extends Project {
  dsn: string;
}

export interface CreateProjectInput {
  slug: string;
  name: string;
}

export interface UpdateProjectInput {
  name: string;
}

export type ProjectChanges = UpdateProjectInput;

/** What was deleted together with a project. */
export interface DeletedProject {
  slug: string;
  issues: number;
  events: number;
}

export interface CachedProject {
  project: Project;
  fetchedAt: number;
}
