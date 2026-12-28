import type {
  Api,
  BulkAction,
  DeletedProject,
  IssuePage,
  IssueStatus,
  MailSettings,
  MailSettingsInput,
  MailTestResult,
  NewProject,
  Overview,
  Project,
  ProjectPage,
  ProjectUpdate,
  QueuePage,
  Session,
} from './api.models.ts';
import { auth } from './auth.svelte.ts';

export interface FieldProblem {
  path: string;
  message: string;
}

/** Thrown for non-2xx answers; `status` lets pages show "not found" vs. "server down", `details` field problems. */
export class ApiError extends Error {
  public constructor(
    public readonly status: number,
    message: string,
    public readonly details: FieldProblem[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The real API (/app/api, same origin, session cookie). A 401 anywhere shows the login form. */
export class HttpApi implements Api {
  private static readonly BASE = `${import.meta.env.BASE_URL}api`;

  public async login(user: string, password: string): Promise<void> {
    await this.request('POST', '/login', { user, password }, { authFailureIsError: true });
    auth.loggedIn = true;
  }

  public async logout(): Promise<void> {
    await this.request('POST', '/logout');
    auth.loggedIn = false;
  }

  public session(): Promise<Session> {
    return this.request('GET', '/session');
  }

  public overview(): Promise<Overview> {
    return this.request('GET', '/overview');
  }

  public createProject(input: NewProject): Promise<Project> {
    return this.request('POST', '/projects', input);
  }

  public getProject(slug: string): Promise<Project> {
    return this.request('GET', `/projects/${encodeURIComponent(slug)}`);
  }

  public updateProject(slug: string, update: ProjectUpdate): Promise<Project> {
    return this.request('PATCH', `/projects/${encodeURIComponent(slug)}`, update);
  }

  public rotateKey(slug: string): Promise<Project> {
    return this.request('POST', `/projects/${encodeURIComponent(slug)}/rotate-key`);
  }

  public deleteProject(slug: string): Promise<DeletedProject> {
    return this.request('DELETE', `/projects/${encodeURIComponent(slug)}`);
  }

  public project(slug: string, search: string): Promise<ProjectPage> {
    return this.request('GET', `/projects/${encodeURIComponent(slug)}/issues${search}`);
  }

  public allIssues(search: string): Promise<ProjectPage> {
    return this.request('GET', `/issues${search}`);
  }

  public async bulk(action: BulkAction, issueIds: string[]): Promise<number> {
    return (await this.request<{ done: number }>('POST', '/issues/bulk', { action, issueIds })).done;
  }

  public issue(issueId: string, eventId: string | null): Promise<IssuePage> {
    return this.request('GET', `/issues/${encodeURIComponent(issueId)}${eventId ? `?event=${encodeURIComponent(eventId)}` : ''}`);
  }

  public setIssueStatus(issueId: string, status: IssueStatus): Promise<IssuePage> {
    return this.request('POST', `/issues/${encodeURIComponent(issueId)}/${status === 'resolved' ? 'resolve' : 'reopen'}`);
  }

  public mailSettings(): Promise<MailSettings> {
    return this.request('GET', '/settings/mail');
  }

  public saveMailSettings(input: MailSettingsInput): Promise<MailSettings> {
    return this.request('PUT', '/settings/mail', input);
  }

  public testMail(to: string): Promise<MailTestResult> {
    return this.request('POST', '/settings/mail/test', { to });
  }

  public queue(): Promise<QueuePage> {
    return this.request('GET', '/queue');
  }

  private async request<T>(method: string, path: string, body?: unknown, opts: { authFailureIsError?: boolean } = {}): Promise<T> {
    const res = await fetch(`${HttpApi.BASE}${path}`, {
      method,
      credentials: 'same-origin',
      headers: { accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && !opts.authFailureIsError) auth.lost();
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as { error?: string; details?: FieldProblem[] } | null;
      throw new ApiError(res.status, err?.error ?? `HTTP ${res.status}`, Array.isArray(err?.details) ? err.details : []);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }
}
