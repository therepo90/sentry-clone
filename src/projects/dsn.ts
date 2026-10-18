import type { Project } from './projects.models.ts';

/**
 * Sentry-style DSN that tells the client library where and how to report:
 * `<scheme>://<projectKey>@<host>[:port][/base-path]/<projectSlug>`, e.g. https://3f9a…@errors.example.com/shop
 */
export class Dsn {
  public static forProject(publicUrl: string, project: Project): string {
    const u = new URL(publicUrl);
    const base = u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${encodeURIComponent(project.key)}@${u.host}${base}/${encodeURIComponent(project.slug)}`;
  }
}
