import type { ParsedDsn } from './client.models.js';

/** Parses `<scheme>://<projectKey>@<host>[:port][/base]/<projectSlug>`. Throws a readable error when malformed. */
export function parseDsn(dsn: string): ParsedDsn {
  let url: URL;
  try {
    url = new URL(dsn);
  } catch {
    throw new Error(`[lighty] invalid DSN "${dsn}": expected https://<key>@<host>/<project>`);
  }
  const projectKey = decodeURIComponent(url.username);
  const segments = url.pathname.split('/').filter(Boolean);
  const projectSlug = segments.pop();
  if (!projectKey || !projectSlug || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
    throw new Error(`[lighty] invalid DSN "${dsn}": expected https://<key>@<host>/<project>`);
  }
  const base = segments.length ? `/${segments.join('/')}` : '';
  return { baseUrl: `${url.protocol}//${url.host}${base}`, projectKey, projectSlug: decodeURIComponent(projectSlug) };
}
