import type {
  Api,
  ErrorEvent,
  Issue,
  IssuePage,
  IssueQuery,
  IssueRow,
  Level,
  NotificationStatus,
  Overview,
  Project,
  ProjectPage,
  QueuePage,
  Session,
  StackFrame,
  TagSummary,
} from './api.models.ts';
import { ApiError } from './http-api.ts';

/*
 * Generated data for `npm run dev:mock` - three projects, a dozen issues with real-looking stack traces,
 * 14 days of events. Deterministic, so screenshots are repeatable.
 */

const DAYS = 14;
const DAY_MS = 86_400_000;
const PAGE_SIZE = 50;

let seed = 7;
function rnd(): number {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

interface IssueSpec {
  project: string;
  level: Level;
  type: string;
  value: string;
  frames: [fn: string, file: string, line: number][];
  events: number;
  firstDaysAgo: number;
  mail: NotificationStatus;
  /** 0..1, how much of the volume is in the last days */
  recent: number;
}

const PROJECTS: Project[] = [
  project('shop', 'Shop', ['dev@shop.example', 'ops@shop.example']),
  project('billing-api', 'Billing API', ['billing@shop.example']),
  project('admin', 'Admin panel', []),
];

const SPECS: IssueSpec[] = [
  spec('shop', 'fatal', 'TypeError', "Cannot read properties of undefined (reading 'items')", [['cartTotal', '/app/src/cart/total.ts', 18], ['checkout', '/app/src/routes/checkout.ts', 41], ['Layer.handle', '/app/node_modules/express/lib/router/layer.js', 95], ['next', '/app/node_modules/express/lib/router/route.js', 149], ['handleRequest', '/app/src/server.ts', 77]], 412, 3, 'sent', 0.9),
  spec('shop', 'error', 'PaymentDeclinedError', 'Card was declined by issuer (code 05)', [['chargeCard', '/app/src/payments/stripe.ts', 63], ['placeOrder', '/app/src/orders/place.ts', 28]], 96, 6, 'sent', 0.5),
  spec('shop', 'warning', 'TimeoutError', 'Payment provider did not answer within 3000 ms', [['withTimeout', '/app/src/lib/timeout.ts', 12], ['chargeCard', '/app/src/payments/stripe.ts', 58]], 58, 12, 'sent', 0.3),
  spec('shop', 'error', 'SyntaxError', 'Unexpected token \'<\', "<!DOCTYPE "... is not valid JSON', [['JSON.parse', '<anonymous>', 0], ['loadConfig', '/app/src/config.ts', 22]], 31, 0, 'pending', 1),
  spec('shop', 'error', 'RangeError', 'Invalid array length', [['buildInvoice', '/app/src/invoices/pdf.ts', 104], ['renderPdf', '/app/src/invoices/render.ts', 9]], 9, 9, 'sent', 0.1),
  spec('shop', 'info', 'Nightly export finished with skipped rows', '', [], 4, 13, 'skipped', 0.2),
  spec('shop', 'error', 'Error', 'connect ECONNREFUSED 10.0.3.14:6379', [['RedisClient.connect', '/app/node_modules/redis/dist/index.js', 211], ['getSession', '/app/src/session.ts', 30]], 2, 2, 'failed', 0.5),
  spec('billing-api', 'error', 'ValidationError', 'invoice.amount must be a positive number', [['validateInvoice', '/srv/billing/src/invoices/validate.ts', 44], ['createInvoice', '/srv/billing/src/invoices/create.ts', 17]], 37, 8, 'sent', 0.4),
  spec('billing-api', 'fatal', 'Error', 'Database pool exhausted (max 20)', [['Pool.acquire', '/srv/billing/node_modules/pg-pool/index.js', 104], ['query', '/srv/billing/src/db.ts', 31]], 5, 1, 'sent', 1),
  spec('billing-api', 'warning', 'DeprecationWarning', 'Buffer() is deprecated due to security and usability issues', [['legacyHash', '/srv/billing/src/legacy/hash.ts', 7]], 120, 13, 'sent', 0.2),
  spec('admin', 'error', 'ChunkLoadError', 'Loading chunk 482 failed.', [['requireEnsure', 'https://admin.shop.example/assets/index-9f1c2.js', 1], ['loadRoute', 'https://admin.shop.example/assets/router-3ab1.js', 1]], 14, 4, 'skipped', 0.6),
];

function project(slug: string, name: string, notifyEmails: string[]): Project {
  const at = new Date(Date.now() - 30 * DAY_MS).toISOString();
  return { slug, name, key: `${slug}-${'3f9a1c2b77e04d1a'.repeat(3)}`, notifyEmails, createdAt: at, updatedAt: at };
}

function spec(
  projectSlug: string,
  level: Level,
  type: string,
  value: string,
  frames: IssueSpec['frames'],
  events: number,
  firstDaysAgo: number,
  mail: NotificationStatus,
  recent: number,
): IssueSpec {
  return { project: projectSlug, level, type, value, frames, events, firstDaysAgo, mail, recent };
}

interface MockIssue {
  issue: Issue;
  events: ErrorEvent[];
  frames: StackFrame[];
  daily: number[];
}

const today = Math.floor(Date.now() / DAY_MS);
const firstDay = today - DAYS + 1;
const ISSUES: MockIssue[] = SPECS.map((s, i) => build(s, i));

function build(s: IssueSpec, index: number): MockIssue {
  const issueId = `mock${String(index).padStart(2, '0')}${'0'.repeat(26)}`.slice(0, 32);
  const title = s.value ? `${s.type}: ${s.value}` : s.type;
  const stack = s.frames.length
    ? [`${title}`, ...s.frames.map(([fn, file, line]) => `    at ${fn} (${file}:${line}:${(line % 37) + 5})`)].join('\n')
    : '';
  const frames: StackFrame[] = s.frames.map(([fn, file, line]) => ({
    fn,
    file,
    line: line || null,
    column: line ? (line % 37) + 5 : null,
    inApp: !/node_modules|<anonymous>/.test(file),
    code: '',
    raw: `at ${fn} (${file}:${line})`,
  }));
  // spread the events over the days since first seen, weighted towards the recent end
  const daily = new Array<number>(DAYS).fill(0);
  const span = Math.min(DAYS, s.firstDaysAgo + 1);
  for (let n = 0; n < s.events; n++) {
    const back = rnd() < s.recent ? Math.floor(rnd() * Math.min(2, span)) : Math.floor(rnd() * span);
    const idx = DAYS - 1 - back;
    daily[idx] = (daily[idx] ?? 0) + 1;
  }
  const lastDayIndex = daily.findLastIndex((v) => v > 0);
  const lastSeen = new Date((firstDay + lastDayIndex) * DAY_MS + Math.floor(rnd() * 20) * 3_600_000);
  const lastSeenAt = Math.min(lastSeen.getTime(), Date.now() - Math.floor(rnd() * 3_000_000));
  const createdAt = new Date(Date.now() - s.firstDaysAgo * DAY_MS - 3_600_000).toISOString();
  const events: ErrorEvent[] = Array.from({ length: Math.min(8, s.events) }, (_, k) => {
    const at = new Date(lastSeenAt - k * 37 * 60_000).toISOString();
    const user: Record<string, string> = k % 2 ? { id: String(40 + k), email: `user${40 + k}@example.com` } : {};
    return {
      eventId: `e${index}${k}-0000-4000-8000-${String(index * 100 + k).padStart(12, '0')}`,
      projectSlug: s.project,
      issueId,
      receivedAt: at,
      timestamp: at,
      level: s.level,
      message: s.frames.length ? '' : title,
      exception: s.frames.length ? { type: s.type, value: s.value, stacktrace: stack } : null,
      fingerprint: [],
      environment: k % 4 === 3 ? 'staging' : 'production',
      release: k % 3 === 2 ? `${s.project}@1.4.3-rc1` : `${s.project}@1.4.2`,
      serverName: `web-${(k % 3) + 1}`,
      tags: { component: s.frames[0]?.[1].split('/').at(-2) ?? 'jobs', region: k % 2 ? 'eu-west' : 'eu-central' },
      user,
      extra: k === 0 ? { cartId: 'c-1001', items: null, attempt: 2 } : {},
      request: s.frames.length ? { method: 'POST', url: `https://${s.project}.example/api/${s.frames[0]?.[0].toLowerCase()}` } : null,
    };
  });
  const issue: Issue = {
    issueId,
    projectSlug: s.project,
    title,
    culprit: s.frames[0] ? `${s.frames[0][0]} (${s.frames[0][1]})` : '',
    level: s.level,
    fingerprint: s.frames.length ? ['stack', s.type, ...s.frames.slice(0, 3).map(([fn, file]) => `${fn} (${file})`)] : ['message', '', title],
    firstEventId: events.at(-1)?.eventId ?? '',
    createdAt,
    notification: {
      status: s.mail,
      at: s.mail === 'pending' ? null : createdAt,
      deliveredTo: s.mail === 'sent' ? (PROJECTS.find((p) => p.slug === s.project)?.notifyEmails ?? []) : [],
      rejected: s.mail === 'failed' ? ['ops@shop.example'] : [],
      reason: s.mail === 'skipped' ? 'project has no notifyEmails' : s.mail === 'failed' ? 'every recipient was rejected' : null,
    },
  };
  return { issue, events, frames, daily };
}

function stats(m: MockIssue) {
  return { count: m.daily.reduce((a, b) => a + b, 0), firstSeen: m.issue.createdAt, lastSeen: m.events[0]?.receivedAt ?? m.issue.createdAt };
}

function delay<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), 120 + Math.random() * 180));
}

export class MockApi implements Api {
  public session(): Promise<Session> {
    return delay({
      generatedAt: new Date().toISOString(),
      refreshSec: 0,
      couchUrl: 'http://localhost:5984/_utils/#database/lighty/_all_docs',
      mailUiUrl: 'http://localhost:8025',
      publicUrl: 'http://localhost:3000',
      nav: PROJECTS.map((p) => ({ slug: p.slug, name: p.name, issues: ISSUES.filter((m) => m.issue.projectSlug === p.slug).length })),
      chartDays: DAYS,
      firstDay,
    });
  }

  public overview(): Promise<Overview> {
    return delay({
      projects: PROJECTS.map((project) => {
        const mine = ISSUES.filter((m) => m.issue.projectSlug === project.slug);
        const daily = new Array<number>(DAYS).fill(0).map((_, d) => mine.reduce((n, m) => n + (m.daily[d] ?? 0), 0));
        const last = mine.map((m) => stats(m).lastSeen).sort().at(-1) ?? null;
        return { project, totals: { issues: mine.length, events: daily.reduce((a, b) => a + b, 0), lastSeen: last }, daily };
      }),
    });
  }

  public project(slug: string, search: string): Promise<ProjectPage> {
    const project = PROJECTS.find((p) => p.slug === slug);
    if (!project) return Promise.reject(new ApiError(404, 'Project not found'));
    const params = new URLSearchParams(search);
    const query: IssueQuery = {
      q: params.get('q') ?? '',
      level: (params.get('level') ?? '') as IssueQuery['level'],
      sort: (['last', 'first', 'events'].includes(params.get('sort') ?? '') ? params.get('sort') : 'last') as IssueQuery['sort'],
      page: Math.max(1, Number(params.get('page')) || 1),
    };
    const all: IssueRow[] = ISSUES.filter((m) => m.issue.projectSlug === slug).map((m) => ({ issue: m.issue, stats: stats(m), daily: m.daily }));
    const levelCounts: ProjectPage['levelCounts'] = {};
    for (const r of all) levelCounts[r.issue.level] = (levelCounts[r.issue.level] ?? 0) + 1;
    const q = query.q.toLowerCase();
    const rows = all
      .filter((r) => (!query.level || r.issue.level === query.level) && (!q || `${r.issue.title} ${r.issue.culprit}`.toLowerCase().includes(q)))
      .sort((a, b) =>
        query.sort === 'events'
          ? b.stats.count - a.stats.count
          : query.sort === 'first'
            ? b.stats.firstSeen.localeCompare(a.stats.firstSeen)
            : b.stats.lastSeen.localeCompare(a.stats.lastSeen),
      );
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    return delay({
      project,
      dsn: `http://${project.key}@localhost:3000/${project.slug}`,
      rows: rows.slice((query.page - 1) * PAGE_SIZE, query.page * PAGE_SIZE),
      total: all.length,
      matching: rows.length,
      page: Math.min(query.page, pages),
      pages,
      query,
      levelCounts,
    });
  }

  public issue(issueId: string, eventId: string | null): Promise<IssuePage> {
    const m = ISSUES.find((x) => x.issue.issueId === issueId);
    if (!m) return Promise.reject(new ApiError(404, 'Issue not found'));
    const event = m.events.find((e) => e.eventId === eventId) ?? m.events[0] ?? null;
    return delay({
      project: PROJECTS.find((p) => p.slug === m.issue.projectSlug) ?? null,
      issue: m.issue,
      stats: stats(m),
      daily: m.daily,
      event,
      frames: event?.exception ? m.frames : [],
      recent: m.events,
      tags: tagSummary(m.events),
      couchDocUrl: `http://localhost:5984/_utils/#database/lighty/issue%3A${issueId}`,
    });
  }

  public queue(): Promise<QueuePage> {
    return delay({
      queues: ['ingest', 'notify'],
      counts: [
        { queue: 'ingest', state: 'completed', count: 1873 },
        { queue: 'ingest', state: 'active', count: 2 },
        { queue: 'notify', state: 'completed', count: 41 },
        { queue: 'notify', state: 'retry', count: 1 },
        { queue: 'notify', state: 'failed', count: 1 },
      ],
      problems: [
        {
          id: '4a96498f-90b1-54fb-b2dc-a87e7929f5a8',
          queue: 'notify',
          state: 'retry',
          retryCount: 3,
          createdOn: new Date(Date.now() - 40 * 60_000).toISOString(),
          completedOn: null,
          error: 'Error: mail service answered HTTP 503: upstream unavailable\n    at HttpMailer.send (/app/dist/src/notify/http-mailer.js:47:15)',
        },
        {
          id: '9b1f02aa-1c3e-5d70-8e11-0c6f4f0d2a19',
          queue: 'notify',
          state: 'failed',
          retryCount: 10,
          createdOn: new Date(Date.now() - 2 * DAY_MS).toISOString(),
          completedOn: new Date(Date.now() - DAY_MS).toISOString(),
          error: 'Error: getaddrinfo ENOTFOUND smtp.example.invalid',
        },
      ],
    });
  }
}

function tagSummary(events: ErrorEvent[]): TagSummary[] {
  const counts = new Map<string, Map<string, number>>();
  const add = (k: string, v: string) => {
    if (!v) return;
    const m = counts.get(k) ?? new Map<string, number>();
    counts.set(k, m);
    m.set(v, (m.get(v) ?? 0) + 1);
  };
  for (const e of events) {
    add('environment', e.environment);
    add('release', e.release);
    add('server', e.serverName);
    for (const [k, v] of Object.entries(e.tags)) add(k, v);
  }
  return [...counts].map(([key, m]) => {
    const values = [...m].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
    return { key, values: values.slice(0, 5), total: values.reduce((n, v) => n + v.count, 0) };
  });
}
