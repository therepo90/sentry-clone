<script lang="ts">
  import AppLabel from '../components/AppLabel.svelte';
  import BarChart from '../components/BarChart.svelte';
  import Crumbs from '../components/Crumbs.svelte';
  import LevelBadge from '../components/LevelBadge.svelte';
  import Loading from '../components/Loading.svelte';
  import MailBadge from '../components/MailBadge.svelte';
  import StackTrace from '../components/StackTrace.svelte';
  import TimeAgo from '../components/TimeAgo.svelte';
  import { api } from '../lib/api.ts';
  import type { IssuePage, IssueStatus, Session } from '../lib/api.models.ts';
  import { errorMessage } from '../lib/forms.ts';
  import { num, splitTitle, when } from '../lib/format.ts';
  import { href, link } from '../lib/router.svelte.ts';

  let { issueId, search, session, onChanged }: { issueId: string; search: string; session: Session | null; onChanged: () => void } = $props();
  let data = $state<IssuePage | null>(null);
  let error = $state<unknown>(null);
  let busy = $state(false);
  let actionError = $state('');

  async function setStatus(status: IssueStatus): Promise<void> {
    busy = true;
    actionError = '';
    try {
      const page = await api.setIssueStatus(issueId, status);
      // keep the event the user is looking at
      data = data ? { ...data, issue: page.issue } : page;
      onChanged();
    } catch (err) {
      actionError = errorMessage(err);
    } finally {
      busy = false;
    }
  }

  // ?event=<id> picks one of the recent events
  let eventId = $derived(new URLSearchParams(search).get('event'));

  $effect(() => {
    const id = eventId;
    let live = true;
    api.issue(issueId, id).then(
      (d) => {
        if (!live) return;
        data = d;
        error = null;
      },
      (e: unknown) => live && (error = e),
    );
    return () => (live = false);
  });

  let title = $derived(data ? splitTitle(data.issue.title) : ['', '']);
  let projectHref = $derived(data ? href(`/projects/${encodeURIComponent(data.issue.projectSlug)}`) : href('/'));
  /** Log line time relative to the event: "-4.20 s". */
  function before(lineAt: string, eventAt: string): string {
    const ms = Date.parse(eventAt) - Date.parse(lineAt);
    if (!Number.isFinite(ms)) return '';
    if (ms < 1000) return `-${Math.max(0, ms)} ms`;
    if (ms < 60_000) return `-${(ms / 1000).toFixed(2)} s`;
    if (ms < 3_600_000) return `-${Math.round(ms / 60_000)} min`;
    return `-${Math.round(ms / 3_600_000)} h`;
  }

  const isScalar = (v: unknown) => v === null || ['string', 'number', 'boolean'].includes(typeof v);
  const show = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2));

  const mailText = { pending: 'Waiting in the notify queue.', sent: 'Sent', failed: 'Every recipient was rejected.', skipped: 'Not sent.' } as const;
</script>

<svelte:head><title>{data?.issue.title ?? 'Issue'} - LightyErrors</title></svelte:head>

<Crumbs
  items={[
    { label: 'Projects', href: href('/') },
    { label: data?.project?.name ?? data?.issue.projectSlug ?? '…', href: projectHref },
    { label: title[0] || 'Issue' },
  ]}
/>

{#if !data}
  <Loading {error} />
{:else}
  {@const i = data.issue}
  {@const n = i.notification}
  {@const ev = data.event}
  <header class="issue-head">
    <div class="top">
      <div class="badges">
        {#if i.app}<AppLabel app={i.app} to="{projectHref}?app={encodeURIComponent(i.app)}" />{/if}
        <LevelBadge level={i.level} /><MailBadge status={n.status} />
        {#if i.status === 'resolved'}<span class="state resolved">resolved {#if i.resolvedAt}<TimeAgo at={i.resolvedAt} />{/if}</span>{/if}
        {#if i.regressions > 0}<span class="state back">came back {i.regressions === 1 ? 'once' : `${i.regressions} times`}</span>{/if}
      </div>
      {#if i.status === 'resolved'}
        <button class="status-btn reopen" type="button" disabled={busy} onclick={() => void setStatus('unresolved')}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 10a6 6 0 1 0 2-4.5M4 3v3.5h3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
          {busy ? 'Reopening…' : 'Reopen'}
        </button>
      {:else}
        <button class="status-btn resolve" type="button" disabled={busy} onclick={() => void setStatus('resolved')}>
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
          {busy ? 'Resolving…' : 'Resolve'}
        </button>
      {/if}
    </div>
    {#if actionError}<p class="notice bad" role="alert">{actionError}</p>{/if}
    <h1><span class="type">{title[0]}</span>{#if title[1]}<span class="value">{title[1]}</span>{/if}</h1>
    {#if i.culprit}<code class="culprit">{i.culprit}</code>{/if}
    {#if i.status === 'resolved'}<p class="resolved-note">Marked as done. If this error happens again, the issue reopens and the alert recipients get one e-mail.</p>{/if}
  </header>

  <div class="grid">
    <div class="main-col">
      {#if ev}
        <section class="panel event-head">
          <div class="event-id"><h2>Event</h2><code class="muted">{ev.eventId}</code></div>
          <dl class="facts">
            <div><dt>Received</dt><dd title={ev.receivedAt}>{when(ev.receivedAt)}</dd></div>
            {#if ev.app}<div><dt>App</dt><dd>{ev.app}</dd></div>{/if}
            {#if ev.environment}<div><dt>Environment</dt><dd>{ev.environment}</dd></div>{/if}
            {#if ev.release}<div><dt>Release</dt><dd>{ev.release}</dd></div>{/if}
            {#if ev.serverName}<div><dt>Server</dt><dd>{ev.serverName}</dd></div>{/if}
          </dl>
        </section>

        {#if Object.keys(ev.extra).length}
          <section class="panel context">
            <h3>Context <span class="muted">what this event is about</span></h3>
            <dl class="ctx">
              {#each Object.entries(ev.extra) as [k, v] (k)}
                <dt>{k}</dt>
                <dd>{#if isScalar(v)}<span class="scalar" class:nil={v === null}>{v === null ? 'null' : String(v)}</span>{:else}<pre class="code wrap">{show(v)}</pre>{/if}</dd>
              {/each}
            </dl>
          </section>
        {/if}

        {#if ev.exception}
          <section class="panel">
            <h3>Exception</h3>
            <p class="exc"><b>{ev.exception.type}</b>{#if ev.exception.value}<span>{ev.exception.value}</span>{/if}</p>
            {#if data.frames.length}<StackTrace frames={data.frames} />{/if}
            {#if ev.exception.stacktrace}
              <details class="raw"><summary>Raw stack trace</summary><pre class="code">{ev.exception.stacktrace}</pre></details>
            {/if}
          </section>
        {/if}

        {#if ev.logs?.length}
          <section class="panel">
            <h3>Log <span class="muted">{ev.logs.length} line{ev.logs.length === 1 ? '' : 's'} before the event</span></h3>
            <ol class="log">
              {#each ev.logs as l, n (n)}
                <li class="lv-{l.level}">
                  <span class="t" title={l.timestamp}>{before(l.timestamp, ev.timestamp)}</span>
                  <span class="lv">{l.level}</span>
                  <span class="msg">{l.message}{#if l.data}<span class="data">{JSON.stringify(l.data)}</span>{/if}</span>
                </li>
              {/each}
              <li class="lv-event"><span class="t">0</span><span class="lv">event</span><span class="msg">{title[0]}{title[1] ? `: ${title[1]}` : ''}</span></li>
            </ol>
          </section>
        {/if}

        {#if ev.message && (!ev.exception || ev.message !== ev.exception.value)}
          <section class="panel"><h3>Message</h3><p class="message">{ev.message}</p></section>
        {/if}

        {#if ev.request && (ev.request.url || ev.request.method)}
          <section class="panel">
            <h3>Request</h3>
            <p class="request"><span class="method">{ev.request.method || 'GET'}</span><code>{ev.request.url}</code></p>
          </section>
        {/if}

        {#if Object.keys(ev.user).length}
          <section class="panel">
            <h3>User</h3>
            <dl class="kv">{#each Object.entries(ev.user) as [k, v] (k)}<dt>{k}</dt><dd>{v}</dd>{/each}</dl>
          </section>
        {/if}

        {#if Object.keys(ev.tags).length}
          <section class="panel">
            <h3>Tags</h3>
            <div class="tags">
              {#each Object.entries(ev.tags) as [k, v] (k)}<span class="tag"><span class="k">{k}</span><span class="v">{v}</span></span>{/each}
            </div>
          </section>
        {/if}

      {:else}
        <section class="panel"><p class="muted">No event stored for this issue.</p></section>
      {/if}
    </div>

    <aside class="side-col">
      <section class="panel stats">
        <div class="stat"><span class="big">{num(data.stats?.count ?? 0)}</span><span class="lbl">events</span></div>
        <div class="stat"><span class="mid"><TimeAgo at={data.stats?.firstSeen ?? i.createdAt} /></span><span class="lbl">first seen</span></div>
        <div class="stat"><span class="mid"><TimeAgo at={data.stats?.lastSeen ?? null} /></span><span class="lbl">last seen</span></div>
        <div class="chart"><BarChart series={data.daily} firstDay={session?.firstDay ?? 0} height={64} axis /></div>
      </section>

      {#if data.recent.length}
        <section class="panel">
          <h3>Recent events</h3>
          <ol class="events">
            {#each data.recent as r (r.eventId)}
              <li class:on={ev?.eventId === r.eventId}>
                <a href="{href(`/issues/${encodeURIComponent(i.issueId)}`)}?event={encodeURIComponent(r.eventId)}" use:link>
                  <TimeAgo at={r.receivedAt} />
                  <span class="muted">{[r.environment, r.release].filter(Boolean).join(' / ') || r.eventId.slice(0, 8)}</span>
                </a>
              </li>
            {/each}
          </ol>
        </section>
      {/if}

      {#if data.tags.length}
        <section class="panel">
          <h3>Tags <span class="muted">in the latest {data.recent.length} events</span></h3>
          {#each data.tags as t (t.key)}
            <div class="tagsum">
              <div class="tagsum-k">{t.key}</div>
              {#each t.values as v (v.value)}
                {@const pct = Math.round((v.count / Math.max(1, t.total)) * 100)}
                <div class="tagsum-row" title="{v.count} of {t.total}">
                  <span class="bar" style:width="{pct}%"></span><span class="v">{v.value}</span><span class="p">{pct}%</span>
                </div>
              {/each}
            </div>
          {/each}
        </section>
      {/if}

      <section class="panel">
        <h3>Alert e-mail</h3>
        <p class="mailtext"><MailBadge status={n.status} /> {mailText[n.status]} {#if n.status === 'sent' && n.at}{when(n.at)}{/if}</p>
        {#if n.deliveredTo.length}<p class="small">To {n.deliveredTo.join(', ')}</p>{/if}
        {#if n.rejected.length}<p class="small">Rejected: {n.rejected.join(', ')}</p>{/if}
        {#if n.reason}<p class="small muted">{n.reason}</p>{/if}
        <p class="small muted">One e-mail per issue, and one more if it comes back after being resolved. Other repeats are only counted.</p>
      </section>

      <section class="panel details">
        <h3>Details</h3>
        <dl class="kv">
          <dt>Issue id</dt><dd><code>{i.issueId}</code></dd>
          <dt>Grouped by</dt><dd>{i.fingerprint[0] ?? ''} fingerprint</dd>
          <dt>Raw data</dt><dd><a href="{href(`/api/issues/${encodeURIComponent(i.issueId)}`)}" target="_blank">JSON</a>, <a href={data.couchDocUrl} target="_blank" rel="noopener">CouchDB</a></dd>
        </dl>
      </section>
    </aside>
  </div>
{/if}

<style lang="scss">
  @use '../styles/tokens' as *;

  .issue-head {
    padding: 4px 0 22px;
    margin-bottom: 22px;
    border-bottom: 1px solid var(--line-2);

    h1 {
      font-size: 30px;
      line-height: 1.2;
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-width: 1000px;
      word-break: break-word;

      @include narrow {
        font-size: 24px;
      }
    }
  }

  .top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 12px;
  }

  .badges {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }

  .state {
    font-size: 12px;
    font-weight: 500;
    padding: 2px 9px;
    border-radius: 999px;

    &.resolved {
      background: var(--ok-soft);
      color: var(--ok);
    }

    &.back {
      background: var(--warning-soft);
      color: var(--warning);
    }
  }

  .resolved-note {
    margin-top: 12px;
    font-size: 14px;
    color: var(--ok);
  }

  .type {
    font-weight: 700;
    letter-spacing: -0.02em;
  }

  .value {
    font-weight: 400;
    color: var(--ink-2);
    font-size: 22px;
    letter-spacing: -0.01em;

    @include narrow {
      font-size: 18px;
    }
  }

  .culprit {
    display: block;
    font-size: 13.5px;
    margin-top: 8px;
    color: var(--ink-2);
    word-break: break-all;
  }

  .grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 320px;
    gap: 24px;
    align-items: start;

    @media (max-width: $bp-wide) {
      grid-template-columns: 1fr;
    }
  }

  .side-col :global(.panel) {
    padding: 16px 18px;
  }

  .event-head {
    display: flex;
    justify-content: space-between;
    gap: 18px;
    flex-wrap: wrap;
    align-items: flex-start;
  }

  .event-id {
    display: flex;
    flex-direction: column;
    gap: 2px;

    code {
      font-size: 12px;
    }
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 26px;
    margin: 0;

    div {
      display: flex;
      flex-direction: column;
    }

    dt {
      font-size: 12px;
      color: var(--muted);
    }

    dd {
      margin: 0;
      font-size: 14px;
    }
  }

  .exc {
    font-size: 16px;
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: baseline;
    margin-bottom: 14px;

    span {
      color: var(--ink-2);
      word-break: break-word;
    }
  }

  .raw {
    margin-top: 12px;
  }

  .message {
    white-space: pre-wrap;
    word-break: break-word;
  }

  .request {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;

    code {
      word-break: break-all;
    }
  }

  .method {
    font: 600 12px var(--mono);
    background: var(--ink);
    color: #fff;
    padding: 2px 8px;
    border-radius: 5px;
  }

  .kv {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 6px 18px;
    margin: 0;
    font-size: 14px;

    dt {
      color: var(--muted);
    }

    dd {
      margin: 0;
      word-break: break-word;
    }
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .tag {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 7px;
    overflow: hidden;
    font-size: 13px;

    .k {
      background: var(--canvas);
      color: var(--ink-2);
      padding: 3px 9px;
      border-right: 1px solid var(--line);
    }

    .v {
      padding: 3px 9px;
    }
  }

  .status-btn {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    flex-shrink: 0;
    font: 650 16px/1 var(--sans);
    padding: 13px 26px;
    border-radius: 12px;
    border: 1px solid transparent;
    cursor: pointer;
    transition:
      transform 0.08s,
      box-shadow 0.15s,
      background 0.15s;

    &:disabled {
      opacity: 0.6;
      cursor: progress;
    }

    &:active:not(:disabled) {
      transform: translateY(1px);
    }

    &.resolve {
      background: var(--ok);
      color: #fff;
      box-shadow:
        0 1px 0 rgba(255, 255, 255, 0.25) inset,
        0 6px 18px -6px var(--ok);

      &:hover:not(:disabled) {
        filter: brightness(1.07);
        box-shadow:
          0 1px 0 rgba(255, 255, 255, 0.25) inset,
          0 10px 24px -8px var(--ok);
      }
    }

    &.reopen {
      background: #fff;
      color: var(--ink);
      border-color: var(--line);

      &:hover:not(:disabled) {
        background: var(--canvas);
      }
    }

    @include narrow {
      padding: 11px 18px;
      font-size: 15px;
    }
  }

  .context {
    border-left: 3px solid var(--cobalt);
  }

  .ctx {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 8px 20px;
    margin: 0;
    font-size: 14px;
    align-items: baseline;

    dt {
      font: 600 13px var(--mono);
      color: var(--ink-2);
    }

    dd {
      margin: 0;
      min-width: 0;
    }

    pre {
      margin: 0;
      font-size: 12.5px;
    }

    @include narrow {
      grid-template-columns: 1fr;
      gap: 2px;

      dd {
        margin-bottom: 8px;
      }
    }
  }

  .scalar {
    font-family: var(--mono);
    font-size: 13px;
    word-break: break-word;

    &.nil {
      color: var(--muted);
      font-style: italic;
    }
  }

  .log {
    list-style: none;
    margin: 0;
    padding: 0;
    font: 12.5px/1.5 var(--mono);
    border: 1px solid var(--line-2);
    border-radius: 10px;
    overflow: hidden;
    max-height: 460px;
    overflow-y: auto;

    li {
      display: grid;
      grid-template-columns: 72px 64px minmax(0, 1fr);
      gap: 10px;
      padding: 5px 12px;
      border-top: 1px solid var(--line-2);

      &:first-child {
        border-top: 0;
      }
    }

    .t {
      color: var(--muted);
      text-align: right;
    }

    .lv {
      text-transform: uppercase;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: var(--muted);
      padding-top: 1px;
    }

    .msg {
      white-space: pre-wrap;
      word-break: break-word;
    }

    .data {
      display: block;
      color: var(--ink-2);
      opacity: 0.8;
    }

    .lv-warning {
      background: var(--warning-soft);

      .lv {
        color: var(--warning);
      }
    }

    .lv-error {
      background: var(--error-soft);

      .lv {
        color: var(--error);
      }
    }

    .lv-event {
      background: var(--ink);
      color: #fff;

      .t,
      .lv {
        color: rgba(255, 255, 255, 0.7);
      }
    }

    @include narrow {
      li {
        grid-template-columns: 56px minmax(0, 1fr);
      }

      .lv {
        display: none;
      }
    }
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }

  .stat {
    display: flex;
    flex-direction: column;
  }

  .big {
    font-size: 26px;
    font-weight: 650;
    letter-spacing: -0.02em;
    line-height: 1.1;
  }

  .mid {
    font-size: 16px;
    font-weight: 650;
    line-height: 1.6;
  }

  .lbl {
    font-size: 12px;
    color: var(--muted);
  }

  .chart {
    grid-column: 1 / -1;
    margin-top: 6px;
  }

  .events {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 300px;
    overflow-y: auto;

    a {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 7px 10px;
      border-radius: 7px;
      font-size: 13px;
      color: var(--ink);

      &:hover {
        background: var(--canvas);
        text-decoration: none;
      }
    }

    .on a {
      background: var(--cobalt-soft);
      font-weight: 600;
    }

    .muted {
      @include truncate;
    }
  }

  .tagsum {
    margin-bottom: 12px;
  }

  .tagsum-k {
    font-size: 13px;
    font-weight: 600;
    margin-bottom: 4px;
  }

  .tagsum-row {
    position: relative;
    display: flex;
    justify-content: space-between;
    gap: 10px;
    font-size: 12.5px;
    padding: 3px 8px;
    border-radius: 5px;
    overflow: hidden;
    margin-bottom: 2px;

    .bar {
      position: absolute;
      inset: 0 auto 0 0;
      background: var(--cobalt-soft);
    }

    .v,
    .p {
      position: relative;
    }

    .v {
      @include truncate;
    }

    .p {
      color: var(--muted);
    }
  }

  .mailtext {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
    font-size: 14px;
  }

  .small {
    font-size: 13px;
    color: var(--ink-2);
    margin-top: 6px;
  }

  .details {
    font-size: 13px;

    .kv {
      font-size: 13px;
    }
  }
</style>
