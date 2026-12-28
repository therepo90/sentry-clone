/**
 * Tiny History-API router for the app under /app (no dependency). Pages read `router.route`;
 * links use the `link` action or `navigate()`.
 */

export type Route =
  | { name: 'overview' }
  | { name: 'project'; slug: string }
  | { name: 'project-settings'; slug: string }
  | { name: 'settings' }
  | { name: 'issues' }
  | { name: 'issue'; issueId: string }
  | { name: 'queue' }
  | { name: 'not-found' };

const BASE = import.meta.env.BASE_URL.replace(/\/$/, ''); // "/app"

function parse(pathname: string): Route {
  const path = pathname.startsWith(BASE) ? pathname.slice(BASE.length) || '/' : pathname;
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts.length === 0) return { name: 'overview' };
  if (parts[0] === 'projects' && parts.length === 2) return { name: 'project', slug: parts[1]! };
  if (parts[0] === 'projects' && parts.length === 3 && parts[2] === 'settings') return { name: 'project-settings', slug: parts[1]! };
  if (parts[0] === 'settings' && parts.length === 1) return { name: 'settings' };
  if (parts[0] === 'issues' && parts.length === 1) return { name: 'issues' };
  if (parts[0] === 'issues' && parts.length === 2) return { name: 'issue', issueId: parts[1]! };
  if (parts[0] === 'queue' && parts.length === 1) return { name: 'queue' };
  return { name: 'not-found' };
}

class Router {
  public pathname = $state(location.pathname);
  public search = $state(location.search);
  public route = $derived(parse(this.pathname));

  public sync(): void {
    this.pathname = location.pathname;
    this.search = location.search;
  }
}

export const router = new Router();

window.addEventListener('popstate', () => router.sync());

/** App-relative href: href('/projects/shop') -> "/app/projects/shop". */
export function href(path: string): string {
  return `${BASE}${path}`;
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  if (options.replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  router.sync();
  if (!options.replace) window.scrollTo(0, 0);
}

/** use:link on <a href> - in-app navigation without a page load (modifier keys / new tab still work). */
export function link(node: HTMLAnchorElement): { destroy(): void } {
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || node.target) return;
    const url = new URL(node.href, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
    e.preventDefault();
    navigate(url.pathname + url.search);
  };
  node.addEventListener('click', onClick);
  return { destroy: () => node.removeEventListener('click', onClick) };
}
