/**
 * Self test client (HTTP only, like a real application + an operator):
 *  1. ensures project E2E_PROJECT exists (admin API) and gets its key
 *  2. reports 4 events: A twice (different line numbers and ids in the message -> same issue),
 *     A again with the same eventId (-> "duplicate"), B once (other code path -> new issue)
 *  3. waits until the worker processed them: A = 2 events, B = 1, e-mails no longer pending
 *  4. checks exactly 2 e-mails went out for this run (one per new issue, none for the repeat): in Mailpit
 *     (MAIL_TRANSPORT=smtp + E2E_MAILPIT_URL) or in app.log (MAIL_TRANSPORT=log)
 * Run: node --env-file-if-exists=.env --import tsx scripts/e2e.ts   (scripts/selftest.sh does it)
 */
import got, { type Got } from 'got';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';

const env = z
  .object({
    PORT: z.coerce.number().int().positive().default(3000),
    API_URL: z.string().optional(),
    API_SECRET: z.string().min(1),
    APP_LOGIN: z.stringbool().default(true),
    E2E_PROJECT: z.string().default('selftest'),
    E2E_NOTIFY_EMAIL: z.email().default('dev@example.com'),
    E2E_TIMEOUT_SEC: z.coerce.number().int().positive().default(60),
    MAIL_TRANSPORT: z.string().default('log'),
    E2E_APP_LOG: z.string().default('app.log'),
    E2E_MAILPIT_URL: z.string().default(''),
  })
  .parse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v !== '')));

const baseUrl = (env.API_URL ?? `http://localhost:${env.PORT}`).replace(/\/+$/, '');
const api: Got = got.extend({ prefixUrl: baseUrl, throwHttpErrors: false, responseType: 'json', retry: { limit: 0 } });
const admin = { authorization: `Bearer ${env.API_SECRET}` };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const say = (msg: string) => console.log(`    ${msg}`);
const ok = (msg: string) => console.log(`  ✔ ${msg}`);
let failures = 0;
const bad = (msg: string) => {
  failures++;
  console.log(`  ✘ ${msg}`);
};

interface Project {
  slug: string;
  key: string;
}
interface MailSettings {
  recipients: string[];
  smtp: { host: string; port: number; secure: boolean; user: string; from: string };
  subjectPrefix: string;
}
interface Issue {
  issueId: string;
  title: string;
  count: number;
  notification: { status: string; deliveredTo: string[] };
}

async function ensureProject(): Promise<Project> {
  const slug = env.E2E_PROJECT;
  const found = await api.get<Project>(`api/projects/${slug}`, { headers: admin });
  if (found.statusCode === 401) throw new Error('admin API answered 401 - API_SECRET in .env does not match the running app');
  if (found.statusCode === 200) return found.body;
  const created = await api.post<Project>('api/projects', { headers: admin, json: { slug, name: 'Self test' } });
  if (created.statusCode !== 201) throw new Error(`POST /api/projects: HTTP ${created.statusCode} ${JSON.stringify(created.body)}`);
  return created.body;
}

/** Alert recipients are global (Settings > E-mail): make sure E2E_NOTIFY_EMAIL is one of them. */
async function ensureRecipient(): Promise<string[]> {
  const res = await api.get<MailSettings>('api/settings/mail', { headers: admin });
  if (res.statusCode !== 200) throw new Error(`GET /api/settings/mail: HTTP ${res.statusCode}`);
  const s = res.body;
  if (s.recipients.includes(env.E2E_NOTIFY_EMAIL)) return s.recipients;
  const { host, port, secure, user, from } = s.smtp; // no password = keep the stored one
  const saved = await api.put<MailSettings>('api/settings/mail', {
    headers: admin,
    json: { recipients: [...s.recipients, env.E2E_NOTIFY_EMAIL], smtp: { host, port, secure, user, from }, subjectPrefix: s.subjectPrefix },
  });
  if (saved.statusCode !== 200) throw new Error(`PUT /api/settings/mail: HTTP ${saved.statusCode} ${JSON.stringify(saved.body)}`);
  return saved.body.recipients;
}

async function report(project: Project, body: object): Promise<{ status: number; result: { eventId?: string; status?: string } }> {
  const res = await api.post<{ eventId?: string; status?: string }>(`api/projects/${project.slug}/events`, {
    headers: { 'x-project-key': project.key },
    json: body,
  });
  return { status: res.statusCode, result: res.body };
}

async function issues(project: Project): Promise<Issue[]> {
  const res = await api.get<Issue[]>(`api/projects/${project.slug}/issues`, { headers: admin });
  if (res.statusCode !== 200) throw new Error(`GET issues: HTTP ${res.statusCode}`);
  return res.body;
}

/** Mailpit messages whose subject or body mention the run id. */
async function mailpitCount(runId: string): Promise<number> {
  const res = await got.get(`${env.E2E_MAILPIT_URL.replace(/\/+$/, '')}/api/v1/search`, {
    searchParams: { query: runId },
    responseType: 'json',
    retry: { limit: 0 },
  });
  return (res.body as { messages_count?: number }).messages_count ?? 0;
}

/** E-mails written by MAIL_TRANSPORT=log for this run (the subject contains the run id). */
function loggedMails(runId: string): number {
  if (!existsSync(env.E2E_APP_LOG)) return -1;
  return readFileSync(env.E2E_APP_LOG, 'utf8')
    .split('\n')
    .filter((line) => line.includes('"mail (log transport)"') && line.includes(runId)).length;
}

async function main(): Promise<void> {
  const health = await api.get('health');
  if (health.statusCode !== 200) throw new Error(`app not healthy at ${baseUrl}/health: HTTP ${health.statusCode} ${JSON.stringify(health.body)}`);
  ok(`app healthy at ${baseUrl}`);

  const metrics = await api.get('metrics', { headers: admin });
  if (metrics.statusCode === 200) ok('/metrics with API_SECRET: 200');
  else bad(`/metrics with API_SECRET: expected 200, got ${metrics.statusCode}`);
  const metricsWrong = await api.get('metrics', { headers: { authorization: 'Bearer wrong' } });
  if (!env.APP_LOGIN) say('APP_LOGIN=false: the app and /metrics are open, not checked');
  else if (metricsWrong.statusCode === 401) ok('/metrics with a wrong secret: 401');
  else bad(`/metrics with a wrong secret: expected 401, got ${metricsWrong.statusCode}`);
  if (health.headers['content-security-policy']) ok('security headers present');
  else bad('security headers missing');

  const project = await ensureProject();
  const recipients = await ensureRecipient();
  const expectedMails = 2 * recipients.length;
  ok(`project "${project.slug}" ready, e-mails go to ${recipients.join(', ')}`);

  const runId = `run${Date.now().toString(36)}`;
  // the run id is part of the function name so every run creates new issues
  const stack = (fn: string, line: number) =>
    `TypeError: boom\n    at ${fn}_${runId} (/app/dist/main.${randomUUID().slice(0, 8)}.js:${line}:13)\n    at handle (/app/router.js:${line + 3}:7)`;
  const a1 = randomUUID();
  const events = [
    { label: 'A #1', body: { app: 'e2e', eventId: a1, exception: { type: 'TypeError', value: `selftest A ${runId} order 101`, stacktrace: stack('checkout', 10) } }, expect: 'queued' },
    { label: 'A #2', body: { app: 'e2e', exception: { type: 'TypeError', value: `selftest A ${runId} order 202`, stacktrace: stack('checkout', 99) } }, expect: 'queued' },
    { label: 'A #1 resent', body: { app: 'e2e', eventId: a1, exception: { type: 'TypeError', value: `selftest A ${runId} order 101`, stacktrace: stack('checkout', 10) } }, expect: 'duplicate' },
    { label: 'B', body: { app: 'e2e', exception: { type: 'TypeError', value: `selftest B ${runId}`, stacktrace: stack('cart', 5) } }, expect: 'queued' },
  ];
  for (const e of events) {
    const { status, result } = await report(project, e.body);
    if (status === 202 && result.status === e.expect) ok(`${e.label}: 202 ${result.status}`);
    else bad(`${e.label}: expected 202 ${e.expect}, got ${status} ${JSON.stringify(result)}`);
  }
  const rejected = await api.post(`api/projects/${project.slug}/events`, { headers: { 'x-project-key': 'wrong' }, json: { app: 'e2e', message: 'x' } });
  const nameless = await report(project, { message: 'x' });
  if (nameless.status === 400) ok('event without the name of its app: 400');
  else bad(`event without the name of its app: expected 400, got ${nameless.status}`);
  if (rejected.statusCode === 401) ok('wrong project key: 401');
  else bad(`wrong project key: expected 401, got ${rejected.statusCode}`);

  say(`waiting for the workers (up to ${env.E2E_TIMEOUT_SEC}s)...`);
  const deadline = Date.now() + env.E2E_TIMEOUT_SEC * 1000;
  let a: Issue | undefined;
  let b: Issue | undefined;
  for (;;) {
    const list = await issues(project);
    a = list.find((i) => i.title.includes(`selftest A ${runId}`));
    b = list.find((i) => i.title.includes(`selftest B ${runId}`));
    const done = a?.count === 2 && b?.count === 1 && a.notification.status !== 'pending' && b.notification.status !== 'pending';
    if (done || Date.now() > deadline) break;
    await sleep(1000);
  }
  if (a?.count === 2) ok(`issue A: 2 events grouped (${a.issueId})`);
  else bad(`issue A: expected 2 events, got ${a?.count ?? 'no issue'}`);
  if (b?.count === 1) ok(`issue B: 1 event (${b.issueId})`);
  else bad(`issue B: expected 1 event, got ${b?.count ?? 'no issue'}`);
  for (const [name, issue] of [['A', a], ['B', b]] as const) {
    if (issue?.notification.status === 'sent') ok(`issue ${name}: e-mail sent to ${issue.notification.deliveredTo.join(', ')}`);
    else bad(`issue ${name}: e-mail status ${issue?.notification.status ?? 'unknown'} (see /app/queue and app.log)`);
  }

  if (env.MAIL_TRANSPORT === 'smtp' && env.E2E_MAILPIT_URL) {
    let n = 0;
    for (let i = 0; i < 15 && n < expectedMails; i++) {
      n = await mailpitCount(runId);
      if (n < expectedMails) await sleep(1000);
    }
    await sleep(3000); // a wrongly sent third mail (for the repeat) would arrive by now
    n = await mailpitCount(runId);
    if (n === expectedMails) ok(`Mailpit: exactly ${expectedMails} e-mails for this run (one per new issue and recipient, none for the repeat)`);
    else bad(`Mailpit: expected ${expectedMails} e-mails for ${runId}, found ${n} (${env.E2E_MAILPIT_URL})`);
  } else if (env.MAIL_TRANSPORT === 'log') {
    await sleep(3000); // a wrongly sent third mail (for the repeat) would be logged by now
    const n = loggedMails(runId);
    if (n === expectedMails) ok(`app log: exactly ${expectedMails} e-mails for this run (one per new issue and recipient, none for the repeat)`);
    else if (n < 0) say(`${env.E2E_APP_LOG} not found - e-mail count not checked`);
    else bad(`app log: expected ${expectedMails} e-mails for ${runId}, found ${n} (${env.E2E_APP_LOG})`);
  } else {
    say(`MAIL_TRANSPORT=${env.MAIL_TRANSPORT}: check the inbox of ${env.E2E_NOTIFY_EMAIL} - 2 e-mails mentioning ${runId}`);
  }

  say(`app:       ${baseUrl}/app/projects/${project.slug}`);
  if (a) say(`issue A:   ${baseUrl}/app/issues/${a.issueId}`);
  if (failures > 0) throw new Error(`${failures} check(s) failed`);
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.log(`  ✘ ${(err as Error).message ?? err}`);
    process.exit(1);
  },
);
