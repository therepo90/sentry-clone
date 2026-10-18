import type { CouchDoc } from '../storage/couch.models.ts';

/** A project = one application that reports errors. Stored in CouchDB as `project:<slug>`. */
export interface ProjectDoc extends CouchDoc {
  type: 'project';
  slug: string;
  name: string;
  /** Ingest key: clients send it as `X-Project-Key` (or `Authorization: Bearer`). */
  key: string;
  /** Who gets an e-mail when a new issue appears. */
  notifyEmails: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  slug: string;
  name: string;
  key: string;
  notifyEmails: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  slug: string;
  name: string;
  notifyEmails: string[];
}

export interface UpdateProjectInput {
  name?: string;
  notifyEmails?: string[];
}

export interface CachedProject {
  project: Project | null;
  fetchedAt: number;
}
