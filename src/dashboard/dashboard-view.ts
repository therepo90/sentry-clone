import { injectable } from 'inversify';
import type { EventDoc, IssueNotification } from '../issues/issues.models.ts';
import { IssueRepository } from '../issues/issue-repository.ts';
import type {
  IssuePageData,
  IssueQuery,
  OverviewData,
  PageContext,
  ProjectPageData,
  QueuePageData,
  StackFrame,
  TagSummary,
} from './dashboard.models.ts';
import { DashboardStyles } from './dashboard-styles.ts';

/** Renders the dashboard as server-side HTML (light theme, no client-side framework, a few lines of JS for copy buttons). */
@injectable()
export class DashboardView {
  private static readonly JOB_STATES = ['created', 'retry', 'active', 'completed', 'failed', 'cancelled'] as const;
  private static readonly LIBRARY_FRAMES_SHOWN = 0;

  // ------------------------------------------------------------------ pages

  public overview(d: OverviewData): string {
    const e = DashboardView.esc;
    const cards = d.projects
      .map(({ project: p, totals: t, daily }) => {
        const href = `/dashboard/projects/${encodeURIComponent(p.slug)}`;
        return `<a class="pcard" href="${href}">
  <div class="pcard-head"><span class="pmark" style="--h:${DashboardView.hue(p.slug)}">${e(p.name.slice(0, 1).toUpperCase())}</span>
    <span><span class="pcard-name">${e(p.name)}</span><span class="pcard-slug">${e(p.slug)}</span></span></div>
  ${this.chart(daily, d.ctx, 'pcard-chart', 'events per day')}
  <div class="pcard-stats">
    <span><b>${DashboardView.num(t.issues)}</b> ${t.issues === 1 ? 'issue' : 'issues'}</span>
    <span><b>${DashboardView.num(t.events)}</b> ${t.events === 1 ? 'event' : 'events'}</span>
    <span class="muted">${t.lastSeen ? `last ${DashboardView.ago(t.lastSeen, d.ctx.generatedAt)}` : 'no events yet'}</span>
  </div>
  <div class="pcard-mail">${p.notifyEmails.length ? `Alerts to ${p.notifyEmails.map(e).join(', ')}` : 'No alert e-mails set'}</div>
</a>`;
      })
      .join('');
    const empty = `<div class="empty-state">
  <h2>Create your first project</h2>
  <p>A project is one application that reports errors. Create it with the admin API, then copy its DSN into the client.</p>
  <pre class="code">curl -X POST ${e(d.ctx.publicUrl)}/api/projects \\
  -H "Authorization: Bearer $API_SECRET" -H 'Content-Type: application/json' \\
  -d '{"slug":"shop","name":"Shop","notifyEmails":["you@example.com"]}'</pre></div>`;
    const body = `<div class="page-head"><div><h1>Projects</h1><p class="lede">Events per day over the last ${d.ctx.chartDays} days.</p></div></div>
${d.projects.length ? `<div class="pgrid">${cards}</div>` : empty}`;
    return this.page('Projects', body, d.ctx, [{ label: 'Projects', href: null }]);
  }

  public project(d: ProjectPageData): string {
    const e = DashboardView.esc;
    const p = d.project;
    const base = `/dashboard/projects/${encodeURIComponent(p.slug)}`;
    const link = (patch: Partial<IssueQuery>) => DashboardView.queryLink(base, { ...d.query, page: 1, ...patch });
    const levelChips = (['fatal', 'error', 'warning', 'info', 'debug'] as const)
      .filter((l) => d.levelCounts[l])
      .map(
        (l) =>
          `<a class="chip${d.query.level === l ? ' on' : ''}" href="${e(link({ level: d.query.level === l ? '' : l }))}"><span class="dot lvl-${l}"></span>${l} <span class="chip-n">${d.levelCounts[l]}</span></a>`,
      )
      .join('');
    const sortOpt = (v: IssueQuery['sort'], label: string) => `<option value="${v}"${d.query.sort === v ? ' selected' : ''}>${label}</option>`;

    const rows = d.rows
      .map(({ issue: i, stats: s, daily }) => {
        const [type, value] = DashboardView.splitTitle(i.title);
        return `<li class="irow lvl-${e(i.level)}">
  <a class="irow-main" href="/dashboard/issues/${encodeURIComponent(i.issueId)}">
    <span class="irow-title"><b>${e(type)}</b>${value ? `<span class="irow-value">${e(value)}</span>` : ''}</span>
    <span class="irow-meta">
      ${i.culprit ? `<code class="culprit">${e(i.culprit)}</code>` : ''}
      <span class="meta-item" title="First seen ${e(s.firstSeen)}">first seen ${DashboardView.ago(s.firstSeen, d.ctx.generatedAt)}</span>
      ${DashboardView.mailBadge(IssueRepository.notificationOf(i))}
    </span>
  </a>
  <div class="irow-chart">${this.chart(daily, d.ctx, 'spark', 'events per day')}</div>
  <div class="irow-num"><b>${DashboardView.num(s.count)}</b></div>
  <div class="irow-when" title="${e(s.lastSeen)}">${DashboardView.ago(s.lastSeen, d.ctx.generatedAt)}</div>
</li>`;
      })
      .join('');

    const emptyText =
      d.total === 0
        ? `<h2>No errors yet</h2><p>Report one with the client (DSN above) or <code>./scripts/report.sh ${e(p.slug)} &lt;key&gt;</code>.</p>`
        : `<h2>Nothing matches</h2><p><a href="${e(base)}">Clear the filters</a> to see all ${d.total} issues.</p>`;
    const pager =
      d.pages > 1
        ? `<nav class="pager">${d.page > 1 ? `<a class="btn" href="${e(DashboardView.queryLink(base, { ...d.query, page: d.page - 1 }))}">Newer</a>` : ''}
<span class="muted">Page ${d.page} of ${d.pages}</span>${d.page < d.pages ? `<a class="btn" href="${e(DashboardView.queryLink(base, { ...d.query, page: d.page + 1 }))}">Older</a>` : ''}</nav>`
        : '';

    const body = `<div class="page-head">
  <div class="title-row"><span class="pmark big" style="--h:${DashboardView.hue(p.slug)}">${e(p.name.slice(0, 1).toUpperCase())}</span>
    <div><h1>${e(p.name)}</h1><p class="lede">${d.total} ${d.total === 1 ? 'issue' : 'issues'}${p.notifyEmails.length ? `, alerts to ${p.notifyEmails.map(e).join(', ')}` : ', no alert e-mails'}</p></div></div>
  <details class="setup"><summary class="btn">Connect an app</summary>
    <div class="setup-body">
      <label>DSN</label>${DashboardView.copyField(d.dsn)}
      <pre class="code">import * as Lighty from 'lighty-errors-client';

Lighty.init({ dsn: '${e(d.dsn)}' });
try { work(); } catch (err) { Lighty.captureException(err); }
await Lighty.flush(2000);</pre>
      <label>Plain HTTP</label>
      <pre class="code">curl -X POST ${e(d.ctx.publicUrl)}/api/projects/${e(p.slug)}/events \\
  -H 'X-Project-Key: ${e(p.key)}' -H 'Content-Type: application/json' \\
  -d '{"exception":{"type":"TypeError","value":"x is undefined","stacktrace":"TypeError: x is undefined\\n    at main (app.js:1:1)"}}'</pre>
    </div></details>
</div>
<form class="filters" method="get" action="${e(base)}">
  <input class="search" type="search" name="q" value="${e(d.query.q)}" placeholder="Search issues by message or location" aria-label="Search issues">
  ${d.query.level ? `<input type="hidden" name="level" value="${e(d.query.level)}">` : ''}
  <select name="sort" aria-label="Sort issues" onchange="this.form.submit()">${sortOpt('last', 'Last seen')}${sortOpt('first', 'First seen')}${sortOpt('events', 'Most events')}</select>
  <div class="chips">${levelChips}</div>
</form>
${
  d.rows.length
    ? `<div class="ilist"><div class="ilist-head"><span>Issue</span><span class="irow-chart">Last ${d.ctx.chartDays} days</span><span class="irow-num">Events</span><span class="irow-when">Last seen</span></div><ul>${rows}</ul></div>${pager}`
    : `<div class="empty-state">${emptyText}</div>`
}`;
    return this.page(p.name, body, d.ctx, [
      { label: 'Projects', href: '/dashboard' },
      { label: p.name, href: null },
    ]);
  }

  public issue(d: IssuePageData): string {
    const e = DashboardView.esc;
    const i = d.issue;
    const n = IssueRepository.notificationOf(i);
    const [type, value] = DashboardView.splitTitle(i.title);
    const projectName = d.project?.name ?? i.projectSlug;
    const ev = d.event;

    const header = `<div class="issue-head lvl-${e(i.level)}">
  <div class="issue-badges"><span class="level lvl-${e(i.level)}">${e(i.level)}</span>${DashboardView.mailBadge(n)}</div>
  <h1 class="issue-title"><span class="issue-type">${e(type)}</span>${value ? `<span class="issue-value">${e(value)}</span>` : ''}</h1>
  ${i.culprit ? `<code class="culprit big">${e(i.culprit)}</code>` : ''}
</div>`;

    const sideStats = `<section class="panel stats">
  <div class="stat"><span class="stat-n">${DashboardView.num(d.stats?.count ?? 0)}</span><span class="stat-l">events</span></div>
  <div class="stat"><span class="stat-n small" title="${e(d.stats?.firstSeen ?? i.createdAt)}">${DashboardView.ago(d.stats?.firstSeen ?? i.createdAt, d.ctx.generatedAt)}</span><span class="stat-l">first seen</span></div>
  <div class="stat"><span class="stat-n small" title="${e(d.stats?.lastSeen ?? '')}">${d.stats ? DashboardView.ago(d.stats.lastSeen, d.ctx.generatedAt) : 'never'}</span><span class="stat-l">last seen</span></div>
  ${this.chart(d.daily, d.ctx, 'issue-chart', 'events per day', true)}
</section>`;

    const tags = d.tags.length
      ? `<section class="panel"><h3>Tags <span class="muted">in the latest ${d.recent.length} events</span></h3>${d.tags.map((t) => DashboardView.tagBars(t)).join('')}</section>`
      : '';
    const mail = `<section class="panel"><h3>Alert e-mail</h3>${DashboardView.mailDetails(n)}</section>`;
    const meta = `<section class="panel small-print"><h3>Details</h3>
  <dl class="kv"><dt>Issue id</dt><dd><code>${e(i.issueId)}</code></dd>
  <dt>Grouped by</dt><dd>${e(i.fingerprint[0] ?? '')} fingerprint</dd>
  <dt>Raw data</dt><dd><a href="/api/issues/${encodeURIComponent(i.issueId)}">JSON</a>, <a href="${e(d.couchDocUrl)}" target="_blank" rel="noopener">CouchDB</a></dd></dl>
  <details><summary>Fingerprint parts</summary><pre class="code tiny">${e(i.fingerprint.join('\n'))}</pre></details></section>`;

    const eventNav = d.recent.length
      ? `<section class="panel"><h3>Recent events</h3><ol class="events">${d.recent
          .map(
            (r) =>
              `<li${ev && r.eventId === ev.eventId ? ' class="on"' : ''}><a href="?event=${encodeURIComponent(r.eventId)}"><span>${DashboardView.ago(r.receivedAt, d.ctx.generatedAt)}</span><span class="muted">${e([r.environment, r.release].filter(Boolean).join(' / ') || r.eventId.slice(0, 8))}</span></a></li>`,
          )
          .join('')}</ol></section>`
      : '';

    const main = ev ? this.eventDetail(ev, d) : `<section class="panel"><p class="muted">No event stored for this issue.</p></section>`;
    const body = `${header}
<div class="issue-grid"><div class="issue-main">${main}</div><aside class="issue-side">${sideStats}${eventNav}${tags}${mail}${meta}</aside></div>`;
    return this.page(i.title, body, d.ctx, [
      { label: 'Projects', href: '/dashboard' },
      { label: projectName, href: `/dashboard/projects/${encodeURIComponent(i.projectSlug)}` },
      { label: type, href: null },
    ]);
  }

  public queue(d: QueuePageData): string {
    const e = DashboardView.esc;
    const names = [...new Set([...d.queues, ...d.counts.map((c) => c.queue)])];
    const count = (q: string, s: string) => d.counts.find((c) => c.queue === q && c.state === s)?.count ?? 0;
    const cards = names
      .map(
        (q) => `<section class="panel qcard"><h3>${e(q)}</h3><div class="qstates">${DashboardView.JOB_STATES.map(
          (s) => `<div class="qstate st-${s}${count(q, s) ? '' : ' zero'}"><span class="stat-n small">${DashboardView.num(count(q, s))}</span><span class="stat-l">${s}</span></div>`,
        ).join('')}</div></section>`,
      )
      .join('');
    const problems = d.problems
      .map(
        (j) => `<li class="prow"><div class="prow-head"><span class="state st-${e(j.state)}">${e(j.state)}</span><b>${e(j.queue)}</b>
<span class="muted">${j.retryCount} ${j.retryCount === 1 ? 'retry' : 'retries'}, created ${DashboardView.ago(j.createdOn.toISOString(), d.ctx.generatedAt)}</span><code class="muted tiny">${e(j.id)}</code></div>
<pre class="code tiny err">${e(j.error || '(no error recorded)')}</pre></li>`,
      )
      .join('');
    const body = `<div class="page-head"><div><h1>Queue</h1><p class="lede">Reports wait in pg-boss until a worker stores them; alert e-mails go through the second queue.
Finished jobs are archived and deleted after JOB_ARCHIVE_DAYS.</p></div></div>
<div class="qgrid">${cards}</div>
<h2 class="section-title">Retrying and failed jobs</h2>
${problems ? `<ul class="plist">${problems}</ul>` : '<div class="empty-state slim"><p>No job is retrying or failed.</p></div>'}`;
    return this.page('Queue', body, d.ctx, [{ label: 'Queue', href: null }]);
  }

  // ------------------------------------------------------------------ parts

  private eventDetail(ev: EventDoc, d: IssuePageData): string {
    const e = DashboardView.esc;
    const x = ev.exception;
    const facts: [string, string][] = [
      ['Received', ev.receivedAt],
      ['Happened', ev.timestamp],
      ['Environment', ev.environment],
      ['Release', ev.release],
      ['Server', ev.serverName],
    ];
    const head = `<section class="panel event-head"><div class="event-id"><h2>Event</h2><code class="muted">${e(ev.eventId)}</code></div>
<dl class="facts">${facts
      .filter(([, v]) => v)
      .map(([k, v]) => `<div><dt>${k}</dt><dd${k === 'Received' || k === 'Happened' ? ` title="${e(v)}"` : ''}>${e(k === 'Received' || k === 'Happened' ? DashboardView.when(v) : v)}</dd></div>`)
      .join('')}</dl></section>`;

    const message = ev.message && (!x || ev.message !== x.value) ? `<section class="panel"><h3>Message</h3><p class="message">${e(ev.message)}</p></section>` : '';
    const exception = x
      ? `<section class="panel"><h3>Exception</h3>
<p class="exc"><b>${e(x.type)}</b>${x.value ? `<span>${e(x.value)}</span>` : ''}</p>
${d.frames.length ? this.frames(d.frames) : ''}
${x.stacktrace ? `<details class="raw"><summary>Raw stack trace</summary><pre class="code">${e(x.stacktrace)}</pre></details>` : ''}</section>`
      : '';
    const request = ev.request && (ev.request.url || ev.request.method)
      ? `<section class="panel"><h3>Request</h3><p class="request"><span class="method">${e(ev.request.method || 'GET')}</span><code>${e(ev.request.url)}</code></p></section>`
      : '';
    const user = Object.keys(ev.user ?? {}).length ? `<section class="panel"><h3>User</h3>${DashboardView.kv(ev.user)}</section>` : '';
    const tags = Object.keys(ev.tags ?? {}).length
      ? `<section class="panel"><h3>Tags</h3><div class="tagline">${Object.entries(ev.tags)
          .map(([k, v]) => `<span class="tag"><span class="tag-k">${e(k)}</span><span class="tag-v">${e(v)}</span></span>`)
          .join('')}</div></section>`
      : '';
    const extra = Object.keys(ev.extra ?? {}).length
      ? `<section class="panel"><h3>Additional data</h3>${Object.entries(ev.extra)
          .map(([k, v]) => `<div class="extra"><span class="extra-k">${e(k)}</span><pre class="code tiny">${e(typeof v === 'string' ? v : JSON.stringify(v, null, 2))}</pre></div>`)
          .join('')}</section>`
      : '';
    return head + exception + message + request + user + tags + extra;
  }

  /** In-app frames shown, consecutive library frames folded into one expandable row. */
  private frames(frames: StackFrame[]): string {
    const e = DashboardView.esc;
    const one = (f: StackFrame, first: boolean) => `<li class="frame${f.inApp ? ' in-app' : ' lib'}${first ? ' top' : ''}">
<span class="frame-fn">${e(f.fn)}</span><span class="frame-file">${e(f.file)}${f.line !== null ? `<span class="frame-pos">:${f.line}${f.column !== null ? `:${f.column}` : ''}</span>` : ''}</span>
${f.code ? `<code class="frame-code">${e(f.code)}</code>` : ''}</li>`;
    const out: string[] = [];
    let lib: StackFrame[] = [];
    const flush = () => {
      if (lib.length > DashboardView.LIBRARY_FRAMES_SHOWN) {
        out.push(`<li class="frame-fold"><details><summary>${lib.length} library ${lib.length === 1 ? 'frame' : 'frames'}</summary><ol>${lib.map((f) => one(f, false)).join('')}</ol></details></li>`);
      }
      lib = [];
    };
    frames.forEach((f, idx) => {
      if (!f.inApp && idx > 0) {
        lib.push(f);
        return;
      }
      flush();
      out.push(one(f, idx === 0));
    });
    flush();
    return `<ol class="frames">${out.join('')}</ol>`;
  }

  /** Bar chart of events per UTC day. */
  private chart(series: number[], ctx: PageContext, cls: string, label: string, axis = false): string {
    const max = Math.max(1, ...series);
    const total = series.reduce((a, b) => a + b, 0);
    const w = 100 / Math.max(1, series.length);
    const bars = series
      .map((v, i) => {
        const h = v === 0 ? 2 : Math.max(8, Math.round((v / max) * 100));
        const day = DashboardView.dayLabel(ctx.firstDay + i);
        return `<rect x="${(i * w + w * 0.14).toFixed(2)}" y="${100 - h}" width="${(w * 0.72).toFixed(2)}" height="${h}" rx="1" class="${v ? 'bar' : 'bar zero'}"><title>${day}: ${v} ${v === 1 ? 'event' : 'events'}</title></rect>`;
      })
      .join('');
    const svg = `<svg class="${cls}" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${total} ${label}, last ${series.length} days">${bars}</svg>`;
    if (!axis) return svg;
    return `<figure class="chart-fig">${svg}<figcaption><span>${DashboardView.dayLabel(ctx.firstDay)}</span><span>today</span></figcaption></figure>`;
  }

  private static tagBars(t: TagSummary): string {
    const e = DashboardView.esc;
    return `<div class="tagsum"><div class="tagsum-k">${e(t.key)}</div>${t.values
      .map((v) => {
        const pct = Math.round((v.count / Math.max(1, t.total)) * 100);
        return `<div class="tagsum-row" title="${v.count} of ${t.total}"><span class="tagsum-bar" style="width:${pct}%"></span><span class="tagsum-v">${e(v.value)}</span><span class="tagsum-p">${pct}%</span></div>`;
      })
      .join('')}</div>`;
  }

  private static mailBadge(n: IssueNotification): string {
    const label = n.status === 'sent' ? 'alerted' : n.status === 'pending' ? 'alert pending' : n.status === 'failed' ? 'alert failed' : 'no alert';
    return `<span class="mail mail-${n.status}" title="E-mail: ${n.status}">${label}</span>`;
  }

  private static mailDetails(n: IssueNotification): string {
    const e = DashboardView.esc;
    const text: Record<IssueNotification['status'], string> = {
      pending: 'Waiting in the notify queue.',
      sent: `Sent ${n.at ? DashboardView.when(n.at) : ''}.`,
      failed: 'Every recipient was rejected.',
      skipped: 'Not sent.',
    };
    return `<p class="mailtext">${DashboardView.mailBadge(n)} ${e(text[n.status])}</p>
${n.deliveredTo.length ? `<p class="small-print">To ${n.deliveredTo.map(e).join(', ')}</p>` : ''}
${n.rejected.length ? `<p class="small-print">Rejected: ${n.rejected.map(e).join(', ')}</p>` : ''}
${n.reason ? `<p class="small-print muted">${e(n.reason)}</p>` : ''}
<p class="small-print muted">One e-mail per issue; later events are only counted.</p>`;
  }

  private static kv(o: Record<string, string>): string {
    const e = DashboardView.esc;
    return `<dl class="kv">${Object.entries(o)
      .map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v)}</dd>`)
      .join('')}</dl>`;
  }

  private static copyField(value: string): string {
    const e = DashboardView.esc;
    return `<div class="copy"><input readonly value="${e(value)}" aria-label="DSN" onfocus="this.select()"><button type="button" class="btn" onclick="navigator.clipboard.writeText(this.previousElementSibling.value).then(()=>{this.textContent='Copied';setTimeout(()=>this.textContent='Copy',1500)})">Copy</button></div>`;
  }

  // ------------------------------------------------------------------ shell

  private page(title: string, body: string, ctx: PageContext, crumbs: { label: string; href: string | null }[]): string {
    const e = DashboardView.esc;
    const refresh = ctx.refreshSec ? `<meta http-equiv="refresh" content="${ctx.refreshSec}">` : '';
    const nav = ctx.nav
      .map(
        (p) =>
          `<a class="nav-item${ctx.activeSlug === p.slug ? ' on' : ''}" href="/dashboard/projects/${encodeURIComponent(p.slug)}"${ctx.activeSlug === p.slug ? ' aria-current="page"' : ''}><span class="pmark tiny" style="--h:${DashboardView.hue(p.slug)}">${e(p.name.slice(0, 1).toUpperCase())}</span><span class="nav-label">${e(p.name)}</span><span class="nav-n">${p.issues}</span></a>`,
      )
      .join('');
    const crumbHtml = crumbs
      .map((c) => (c.href ? `<a href="${e(c.href)}">${e(c.label)}</a>` : `<span aria-current="page">${e(c.label)}</span>`))
      .join('<span class="crumb-sep" aria-hidden="true">/</span>');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${refresh}<title>${e(title)} - LightyErrors</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(DashboardView.LOGO)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap">
<style>${DashboardStyles.CSS}</style></head><body>
<div class="app">
<aside class="side">
  <a class="brand" href="/dashboard">${DashboardView.LOGO}<span>LightyErrors</span></a>
  <nav class="nav" aria-label="Projects"><div class="nav-group"><a class="nav-head${crumbs[0]?.label === 'Projects' && !ctx.activeSlug ? ' on' : ''}" href="/dashboard">Projects</a>${nav || '<span class="nav-empty">No projects yet</span>'}</div>
  <div class="nav-group"><a class="nav-item${title === 'Queue' ? ' on' : ''}" href="/dashboard/queue"><span class="nav-label">Queue</span></a>
  <a class="nav-item" href="${e(ctx.couchUrl)}" target="_blank" rel="noopener"><span class="nav-label">CouchDB</span></a>
  <a class="nav-item" href="/health" target="_blank"><span class="nav-label">Health</span></a>
  <a class="nav-item" href="/metrics" target="_blank"><span class="nav-label">Metrics</span></a></div></nav>
</aside>
<main class="main"><header class="topbar"><nav class="crumbs" aria-label="Breadcrumb">${crumbHtml}</nav><span class="updated" title="${ctx.generatedAt.toISOString()}">Updated ${DashboardView.when(ctx.generatedAt.toISOString())}${ctx.refreshSec ? `, refreshes every ${ctx.refreshSec}s` : ''}</span></header>
<div class="content">${body}</div></main>
</div></body></html>`;
  }

  // ------------------------------------------------------------------ helpers

  public static esc(s: string): string {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  }

  /** "TypeError: x is undefined" -> ["TypeError", "x is undefined"]; a plain message stays whole. */
  public static splitTitle(title: string): [string, string] {
    const m = title.match(/^([A-Za-z_$][\w$.]{0,80}): (.+)$/);
    return m ? [m[1]!, m[2]!] : [title, ''];
  }

  private static queryLink(base: string, q: IssueQuery): string {
    const params = new URLSearchParams();
    if (q.q) params.set('q', q.q);
    if (q.level) params.set('level', q.level);
    if (q.sort !== 'last') params.set('sort', q.sort);
    if (q.page > 1) params.set('page', String(q.page));
    const s = params.toString();
    return s ? `${base}?${s}` : base;
  }

  /** Stable hue per project for its letter mark. */
  private static hue(slug: string): number {
    let h = 0;
    for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return h;
  }

  private static num(n: number): string {
    return n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : String(n);
  }

  private static dayLabel(day: number): string {
    return new Date(day * 86_400_000).toISOString().slice(5, 10);
  }

  private static when(iso: string): string {
    return iso.replace('T', ' ').slice(0, 19) + ' UTC';
  }

  /** "5 min ago" with the exact time as tooltip. */
  private static ago(iso: string, now: Date): string {
    const sec = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 1000));
    const text =
      sec < 45
        ? 'just now'
        : sec < 3600
          ? `${Math.max(1, Math.round(sec / 60))} min ago`
          : sec < 86_400
            ? `${Math.round(sec / 3600)} h ago`
            : `${Math.round(sec / 86_400)} d ago`;
    return `<time datetime="${DashboardView.esc(iso)}" title="${DashboardView.esc(DashboardView.when(iso))}">${text}</time>`;
  }

  private static readonly LOGO = `<svg class="logo" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#1C2333"/><path d="M18.6 5 9 18h6.4l-2 9L23 14h-6.4z" fill="#FFC83D"/></svg>`;
}

