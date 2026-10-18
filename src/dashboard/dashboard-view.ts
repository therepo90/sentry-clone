import { injectable } from 'inversify';
import type { EventDoc } from '../issues/issues.models.ts';
import type { IssuePageData, OverviewData, PageContext, ProjectPageData, QueuePageData } from './dashboard.models.ts';

/** Renders the dashboard as self-contained HTML pages (no assets, no JS framework). */
@injectable()
export class DashboardView {
  private static readonly JOB_STATES = ['created', 'retry', 'active', 'completed', 'failed', 'cancelled'] as const;

  public overview(d: OverviewData): string {
    const e = DashboardView.esc;
    const rows = d.projects
      .map(
        ({ project: p, totals: t }) => `<tr>
<td><a href="/dashboard/projects/${encodeURIComponent(p.slug)}"><b>${e(p.name)}</b></a><div class="muted">${e(p.slug)}</div></td>
<td class="num">${t.issues}</td><td class="num">${t.events}</td><td>${DashboardView.ago(t.lastSeen, d.ctx.generatedAt)}</td>
<td class="small">${p.notifyEmails.length ? p.notifyEmails.map(e).join('<br>') : '<span class="muted">nobody</span>'}</td></tr>`,
      )
      .join('');
    const body = `<div class="scroll"><table><thead><tr><th>project</th><th class="num">issues</th><th class="num">events</th><th>last event</th><th>e-mails</th></tr></thead>
<tbody>${rows || '<tr><td colspan="5" class="empty">no projects yet - create one: <code>POST /api/projects</code></td></tr>'}</tbody></table></div>`;
    return this.page('Projects', body, d.ctx);
  }

  public project(d: ProjectPageData): string {
    const e = DashboardView.esc;
    const p = d.project;
    const rows = d.issues
      .map(
        ({ issue: i, stats: s }) => `<tr>
<td><span class="lvl ${e(i.level)}">${e(i.level)}</span></td>
<td class="title"><a href="/dashboard/issues/${encodeURIComponent(i.issueId)}">${e(i.title)}</a><div class="muted mono">${e(i.culprit)}</div></td>
<td class="num">${s.count}</td><td>${DashboardView.ago(s.lastSeen, d.ctx.generatedAt)}</td><td>${DashboardView.ago(s.firstSeen, d.ctx.generatedAt)}</td>
<td>${DashboardView.notification(i.notification.status)}</td></tr>`,
      )
      .join('');
    const more = d.totalIssues > d.issues.length ? `<p class="muted">showing ${d.issues.length} of ${d.totalIssues} issues (DASHBOARD_PAGE_SIZE)</p>` : '';
    const ingestUrl = `${d.ctx.publicUrl}/api/projects/${encodeURIComponent(p.slug)}/events`;
    const body = `<p><a href="/dashboard">&larr; projects</a></p><h2>${e(p.name)} <span class="muted">${e(p.slug)}</span></h2>
<details><summary>project settings and how to report</summary><dl>
<dt>ingest</dt><dd><code>POST ${e(ingestUrl)}</code></dd>
<dt>key</dt><dd><code>X-Project-Key: ${e(p.key)}</code></dd>
<dt>e-mails</dt><dd>${p.notifyEmails.map(e).join(', ') || 'nobody'}</dd>
<dt>created</dt><dd>${e(p.createdAt)}</dd></dl>
<pre>curl -X POST ${e(ingestUrl)} \\
  -H 'Content-Type: application/json' -H 'X-Project-Key: ${e(p.key)}' \\
  -d '{"exception":{"type":"TypeError","value":"x is undefined","stacktrace":"TypeError: x is undefined\\n    at main (app.js:1:1)"}}'</pre></details>
<div class="scroll"><table><thead><tr><th>level</th><th>issue</th><th class="num">events</th><th>last seen</th><th>first seen</th><th>e-mail</th></tr></thead>
<tbody>${rows || '<tr><td colspan="6" class="empty">no issues - nice</td></tr>'}</tbody></table></div>${more}`;
    return this.page(p.name, body, d.ctx);
  }

  public issue(d: IssuePageData): string {
    const e = DashboardView.esc;
    const i = d.issue;
    const n = i.notification;
    const projectLink = `/dashboard/projects/${encodeURIComponent(i.projectSlug)}`;
    const body = `<p><a href="${projectLink}">&larr; ${e(d.project?.name ?? i.projectSlug)}</a></p>
<h2><span class="lvl ${e(i.level)}">${e(i.level)}</span> ${e(i.title)}</h2>
<dl>
<dt>where</dt><dd class="mono">${e(i.culprit) || '<span class="muted">-</span>'}</dd>
<dt>events</dt><dd>${d.stats?.count ?? 0}</dd>
<dt>first seen</dt><dd>${e(d.stats?.firstSeen ?? i.createdAt)}</dd>
<dt>last seen</dt><dd>${e(d.stats?.lastSeen ?? '-')}</dd>
<dt>e-mail</dt><dd>${DashboardView.notification(n.status)} ${n.at ? e(n.at) : ''} ${n.recipients.length ? `to ${n.recipients.map(e).join(', ')}` : ''} ${n.reason ? `<span class="muted">(${e(n.reason)})</span>` : ''}</dd>
<dt>fingerprint</dt><dd class="mono small">${i.fingerprint.map(e).join('<br>')}</dd>
<dt>id</dt><dd class="mono">${e(i.issueId)} · <a href="${e(d.couchDocUrl)}" target="_blank">CouchDB</a> · <a href="/api/issues/${encodeURIComponent(i.issueId)}">JSON</a></dd>
</dl>
<h3>latest ${d.events.length} events</h3>
${d.events.map((ev) => this.event(ev)).join('') || '<p class="empty">no events</p>'}`;
    return this.page(i.title, body, d.ctx);
  }

  public queue(d: QueuePageData): string {
    const e = DashboardView.esc;
    const names = [...new Set([...d.queues, ...d.counts.map((c) => c.queue)])];
    const count = (q: string, s: string) => d.counts.find((c) => c.queue === q && c.state === s)?.count ?? 0;
    const head = DashboardView.JOB_STATES.map((s) => `<th class="num">${s}</th>`).join('');
    const rows = names
      .map((q) => `<tr><td><b>${e(q)}</b></td>${DashboardView.JOB_STATES.map((s) => `<td class="num st-${s}">${count(q, s)}</td>`).join('')}</tr>`)
      .join('');
    const problems = d.problems
      .map(
        (j) => `<tr><td class="mono small">${e(j.id)}</td><td>${e(j.queue)}</td><td class="st-${e(j.state)}">${e(j.state)}</td>
<td class="num">${j.retryCount}</td><td>${DashboardView.ago(j.createdOn.toISOString(), d.ctx.generatedAt)}</td><td><pre class="err">${e(j.error)}</pre></td></tr>`,
      )
      .join('');
    const body = `<h2>pg-boss queues</h2><p class="muted">jobs still in the job table (completed ones are archived after a while, archives deleted after JOB_ARCHIVE_DAYS)</p>
<div class="scroll"><table><thead><tr><th>queue</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
<h2>retrying / failed jobs</h2>
<div class="scroll"><table><thead><tr><th>job</th><th>queue</th><th>state</th><th class="num">retries</th><th>created</th><th>last error</th></tr></thead>
<tbody>${problems || '<tr><td colspan="6" class="empty">none</td></tr>'}</tbody></table></div>`;
    return this.page('Queue', body, d.ctx);
  }

  public static esc(s: string): string {
    return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  }

  private event(ev: EventDoc): string {
    const e = DashboardView.esc;
    const kv = (o: Record<string, unknown>) =>
      Object.entries(o)
        .map(([k, v]) => `<span class="tag">${e(k)}=${e(typeof v === 'string' ? v : JSON.stringify(v))}</span>`)
        .join(' ');
    const meta = [
      ['received', ev.receivedAt],
      ['timestamp', ev.timestamp],
      ['environment', ev.environment],
      ['release', ev.release],
      ['server', ev.serverName],
      ['request', ev.request ? `${ev.request.method} ${ev.request.url}`.trim() : ''],
    ].filter(([, v]) => v);
    return `<section class="event"><div class="muted small mono">${e(ev.eventId)}</div>
<div class="small">${meta.map(([k, v]) => `<b>${e(k!)}</b> ${e(v!)}`).join(' · ')}</div>
${ev.message ? `<p class="msg">${e(ev.message)}</p>` : ''}
${ev.exception ? `<p><b>${e(ev.exception.type)}</b>: ${e(ev.exception.value)}</p>${ev.exception.stacktrace ? `<pre>${e(ev.exception.stacktrace)}</pre>` : ''}` : ''}
${Object.keys(ev.tags).length ? `<div class="small">tags ${kv(ev.tags)}</div>` : ''}
${Object.keys(ev.user).length ? `<div class="small">user ${kv(ev.user)}</div>` : ''}
${Object.keys(ev.extra).length ? `<details><summary class="small">extra</summary><pre>${e(JSON.stringify(ev.extra, null, 2))}</pre></details>` : ''}
</section>`;
  }

  private page(title: string, body: string, ctx: PageContext): string {
    const e = DashboardView.esc;
    const refresh = ctx.refreshSec ? `<meta http-equiv="refresh" content="${ctx.refreshSec}">` : '';
    const mail = ctx.mailUiUrl ? `<a href="${e(ctx.mailUiUrl)}" target="_blank">Mail</a>` : '';
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${refresh}<title>${e(title)} · sentry-clone</title><style>${DashboardView.CSS}</style></head><body>
<header><h1><a href="/dashboard">sentry-clone</a></h1>
<span class="links"><a href="/dashboard">Projects</a><a href="/dashboard/queue">Queue</a><a href="${e(ctx.couchUrl)}" target="_blank">CouchDB</a>${mail}<a href="/metrics">Metrics</a><a href="/health">Health</a></span></header>
${body}
<footer>${ctx.generatedAt.toISOString()}${ctx.refreshSec ? ` · auto-refresh ${ctx.refreshSec}s` : ''}</footer>
</body></html>`;
  }

  private static notification(status: string): string {
    const label = status === 'sent' ? 'sent' : status === 'skipped' ? 'skipped' : 'pending';
    return `<span class="n-${label}">${label}</span>`;
  }

  /** "5 min ago" style, with the exact time as tooltip. */
  private static ago(iso: string | null, now: Date): string {
    if (!iso) return '<span class="muted">never</span>';
    const sec = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 1000));
    const text =
      sec < 60 ? `${sec}s ago` : sec < 3600 ? `${Math.floor(sec / 60)} min ago` : sec < 86_400 ? `${Math.floor(sec / 3600)} h ago` : `${Math.floor(sec / 86_400)} d ago`;
    return `<span title="${DashboardView.esc(iso)}">${text}</span>`;
  }

  private static readonly CSS = `
:root{--bg:#fff;--fg:#1d1d1f;--muted:#6e6e73;--line:#e5e5ea;--chip:#f2f2f7;--ok:#1a7f37;--bad:#c62828;--link:#0b5cad;--warn:#8a6d00}
@media (prefers-color-scheme:dark){:root{--bg:#141416;--fg:#f2f2f7;--muted:#98989f;--line:#2c2c30;--chip:#232327;--ok:#4cc26e;--bad:#ff6b6b;--link:#5aa7ff;--warn:#e0b84a}}
body{margin:0;padding:16px;font:14px/1.45 system-ui,sans-serif;background:var(--bg);color:var(--fg)}
header{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:baseline;margin-bottom:12px}h1{font-size:18px;margin:0}h1 a{color:var(--fg);text-decoration:none}
h2{font-size:17px;margin:14px 0 8px}h3{font-size:15px;margin:18px 0 8px}.links{display:flex;gap:14px;flex-wrap:wrap}a{color:var(--link)}
.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-weight:500;white-space:nowrap}.num{text-align:right}.title{max-width:640px;word-break:break-word}
.muted{color:var(--muted)}.small{font-size:12px}.mono,code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
pre{background:var(--chip);padding:10px;border-radius:6px;font-size:12px;overflow-x:auto;white-space:pre-wrap;word-break:break-word}
.lvl{font-size:11px;font-weight:600;text-transform:uppercase;padding:1px 6px;border-radius:4px;background:var(--chip)}
.lvl.fatal,.lvl.error{color:var(--bad)}.lvl.warning{color:var(--warn)}.lvl.info,.lvl.debug{color:var(--link)}
.n-sent{color:var(--ok)}.n-pending{color:var(--warn)}.n-skipped{color:var(--muted)}
.st-failed{color:var(--bad)}.st-retry{color:var(--warn)}.st-active{color:var(--link)}.st-completed{color:var(--ok)}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:8px 0}dt{color:var(--muted)}dd{margin:0;word-break:break-word}
details{margin:8px 0}summary{cursor:pointer;color:var(--link)}.tag{display:inline-block;background:var(--chip);border-radius:4px;padding:0 6px;margin:2px 2px 0 0}
.event{border-top:1px solid var(--line);padding:10px 0}.msg{white-space:pre-wrap}.err{max-width:640px;margin:0;color:var(--bad)}
.empty{text-align:center;color:var(--muted);padding:24px}footer{margin-top:18px;color:var(--muted);font-size:12px}`;
}
