import type { Api, IssuePage, Overview, ProjectPage, QueuePage, Session } from './api.models.ts';

/** Thrown for non-2xx answers; `status` lets pages show "not found" vs. "server down". */
export class ApiError extends Error {
  public constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The real API (/app/api, same origin, Basic auth credentials of the page are reused by the browser). */
export class HttpApi implements Api {
  private static readonly BASE = `${import.meta.env.BASE_URL}api`;

  public session(): Promise<Session> {
    return this.get('/session');
  }

  public overview(): Promise<Overview> {
    return this.get('/overview');
  }

  public project(slug: string, search: string): Promise<ProjectPage> {
    return this.get(`/projects/${encodeURIComponent(slug)}/issues${search}`);
  }

  public issue(issueId: string, eventId: string | null): Promise<IssuePage> {
    return this.get(`/issues/${encodeURIComponent(issueId)}${eventId ? `?event=${encodeURIComponent(eventId)}` : ''}`);
  }

  public queue(): Promise<QueuePage> {
    return this.get('/queue');
  }

  private async get<T>(path: string): Promise<T> {
    const res = await fetch(`${HttpApi.BASE}${path}`, { headers: { accept: 'application/json' }, credentials: 'same-origin' });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new ApiError(res.status, body?.error ?? `HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  }
}
