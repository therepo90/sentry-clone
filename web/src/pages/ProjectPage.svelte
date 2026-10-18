<script lang="ts">
  import BarChart from '../components/BarChart.svelte';
  import CopyField from '../components/CopyField.svelte';
  import Crumbs from '../components/Crumbs.svelte';
  import Loading from '../components/Loading.svelte';
  import MailBadge from '../components/MailBadge.svelte';
  import ProjectMark from '../components/ProjectMark.svelte';
  import TimeAgo from '../components/TimeAgo.svelte';
  import { api } from '../lib/api.ts';
  import { LEVELS, type IssueQuery, type IssueStatus, type IssueStatusFilter, type ProjectPage, type Session } from '../lib/api.models.ts';
  import { num, splitTitle } from '../lib/format.ts';
  import { href, link, navigate } from '../lib/router.svelte.ts';

  let { slug, search, session, onChanged }: { slug: string; search: string; session: Session | null; onChanged: () => void } = $props();
  let resolving = $state<string | null>(null);
  let reload = $state(0);
  let data = $state<ProjectPage | null>(null);
  let error = $state<unknown>(null);
  let typed = $state<string | null>(null);

  // filters live in the URL (?q=&level=&sort=&page=), so they survive reloads and can be shared
  $effect(() => {
    const s = search;
    void reload;
    let live = true;
    api.project(slug, s).then(
      (d) => {
        if (!live) return;
        data = d;
        error = null;
      },
      (e: unknown) => live && (error = e),
    );
    return () => (live = false);
  });

  let base = $derived(href(`/projects/${encodeURIComponent(slug)}`));

  function urlFor(patch: Partial<IssueQuery>): string {
    const q: IssueQuery = { q: '', level: '', status: 'unresolved', sort: 'last', ...(data?.query ?? {}), page: 1, ...patch };
    const params = new URLSearchParams();
    if (q.q) params.set('q', q.q);
    if (q.status !== 'unresolved') params.set('status', q.status);
    if (q.level) params.set('level', q.level);
    if (q.sort !== 'last') params.set('sort', q.sort);
    if (q.page > 1) params.set('page', String(q.page));
    const s = params.toString();
    return s ? `${base}?${s}` : base;
  }

  async function toggleStatus(issueId: string, status: IssueStatus): Promise<void> {
    resolving = issueId;
    try {
      await api.setIssueStatus(issueId, status);
      reload += 1;
      onChanged();
    } catch {
      // the list stays as it is; the issue page shows errors in detail
    } finally {
      resolving = null;
    }
  }

  function onSearch(e: SubmitEvent): void {
    e.preventDefault();
    navigate(urlFor({ q: (typed ?? data?.query.q ?? '').trim() }), { replace: true });
  }
</script>

<svelte:head><title>{data?.project.name ?? slug} - LightyErrors</title></svelte:head>

<Crumbs items={[{ label: 'Projects', href: href('/') }, { label: data?.project.name ?? slug }]} />

{#if !data}
  <Loading {error} />
{:else}
  {@const p = data.project}
  <div class="page-head">
    <div class="title">
      <ProjectMark slug={p.slug} name={p.name} size="lg" />
      <div>
        <h1>{p.name}</h1>
        <p class="lede">
          {data.statusCounts.unresolved} open, {data.statusCounts.resolved} resolved
        </p>
      </div>
    </div>
    <div class="head-actions">
    <a class="btn" href={href(`/projects/${encodeURIComponent(p.slug)}/settings`)} use:link>Settings</a>
    <details class="connect">
      <summary class="btn">Connect an app</summary>
      <div class="pop">
        <span class="label">DSN</span>
        <CopyField value={p.dsn} label="DSN" />
        <pre class="code">import &#123; Lighty &#125; from 'lighty-errors-client';

Lighty.init(&#123; dsn: '{p.dsn}' &#125;);
try &#123; work(); &#125; catch (err) &#123; Lighty.captureException(err, &#123; extra: &#123; orderId &#125; &#125;); &#125;
await Lighty.flush(2000);</pre>
        <span class="label">Plain HTTP</span>
        <pre class="code">curl -X POST {session?.publicUrl ?? ''}/api/projects/{p.slug}/events \
  -H 'X-Project-Key: {p.key}' -H 'Content-Type: application/json' \
  -d '&#123;"exception":&#123;"type":"TypeError","value":"x is undefined"&#125;&#125;'</pre>
      </div>
    </details>
    </div>
  </div>

  <nav class="tabs" aria-label="Issue status">
    {#each [['unresolved', 'Unresolved', data.statusCounts.unresolved], ['resolved', 'Resolved', data.statusCounts.resolved], ['all', 'All', data.total]] as [value, label, n] (value)}
      <a class="tab" class:on={data.query.status === value} aria-current={data.query.status === value ? 'page' : undefined} href={urlFor({ status: value as IssueStatusFilter, level: '' })} use:link>{label} <span class="n">{n}</span></a>
    {/each}
  </nav>

  <form class="filters" onsubmit={onSearch} role="search">
    <input
      class="search"
      type="search"
      placeholder="Search issues by message or location"
      aria-label="Search issues"
      value={typed ?? data.query.q}
      oninput={(e) => (typed = e.currentTarget.value)}
    />
    <select aria-label="Sort issues" value={data.query.sort} onchange={(e) => navigate(urlFor({ sort: e.currentTarget.value as IssueQuery['sort'] }), { replace: true })}>
      <option value="last">Last seen</option>
      <option value="first">First seen</option>
      <option value="events">Most events</option>
    </select>
    <div class="chips">
      {#each LEVELS.filter((l) => data?.levelCounts[l]) as level (level)}
        <a class="chip" class:on={data.query.level === level} href={urlFor({ level: data.query.level === level ? '' : level })} use:link>
          <span class="dot {level}"></span>{level} <span class="n">{data.levelCounts[level]}</span>
        </a>
      {/each}
    </div>
  </form>

  {#if data.rows.length === 0}
    <div class="empty-state">
      {#if data.total === 0}
        <h2>No errors yet</h2>
        <p>Open "Connect an app", put the DSN into the client and call <code>Lighty.captureException(err)</code>.</p>
      {:else if data.query.status === 'unresolved' && !data.query.q && !data.query.level}
        <h2>All clear</h2>
        <p>Every issue is resolved. If one comes back, it reopens here and you get an e-mail.</p>
      {:else if data.query.status === 'resolved' && !data.query.q && !data.query.level}
        <h2>Nothing resolved yet</h2>
        <p>Resolve an issue once it is fixed; it moves here.</p>
      {:else}
        <h2>Nothing matches</h2>
        <p><a href={base} use:link onclick={() => (typed = null)}>Clear the filters</a> to see all {data.total} issues.</p>
      {/if}
    </div>
  {:else}
    <div class="list">
      <div class="row head" aria-hidden="true">
        <span>Issue</span><span class="chart">Last {session?.chartDays ?? 14} days</span><span class="num">Events</span><span class="when">Last seen</span>
      </div>
      <ul>
        {#each data.rows as { issue, stats, daily } (issue.issueId)}
          {@const [type, value] = splitTitle(issue.title)}
          <li class="row {issue.level}">
            <a class="main" href={href(`/issues/${encodeURIComponent(issue.issueId)}`)} use:link>
              <span class="headline"><b>{type}</b>{#if value}<span class="value">{value}</span>{/if}</span>
              <span class="meta">
                {#if issue.culprit}<code class="culprit">{issue.culprit}</code>{/if}
                <span>first seen <TimeAgo at={stats.firstSeen} /></span>
                <MailBadge status={issue.notification.status} />
                {#if issue.status === 'resolved'}<span class="resolved">resolved</span>{:else if issue.regressions > 0}<span class="back" title="Came back after being resolved">back ×{issue.regressions}</span>{/if}
              </span>
            </a>
            <div class="chart"><BarChart series={daily} firstDay={session?.firstDay ?? 0} /></div>
            <div class="num"><b>{num(stats.count)}</b></div>
            <div class="when">
              <TimeAgo at={stats.lastSeen} />
              <button
                type="button"
                class="quick"
                disabled={resolving === issue.issueId}
                title={issue.status === 'resolved' ? 'Mark as unresolved' : 'Mark as resolved (done)'}
                onclick={() => void toggleStatus(issue.issueId, issue.status === 'resolved' ? 'unresolved' : 'resolved')}
              >{issue.status === 'resolved' ? 'Reopen' : 'Resolve'}</button>
            </div>
          </li>
        {/each}
      </ul>
    </div>
    {#if data.pages > 1}
      <nav class="pager" aria-label="Pages">
        {#if data.page > 1}<a class="btn" href={urlFor({ ...data.query, page: data.page - 1 })} use:link>Newer</a>{/if}
        <span class="muted">Page {data.page} of {data.pages}</span>
        {#if data.page < data.pages}<a class="btn" href={urlFor({ ...data.query, page: data.page + 1 })} use:link>Older</a>{/if}
      </nav>
    {/if}
  {/if}
{/if}

<style lang="scss">
  @use '../styles/tokens' as *;

  .head-actions {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }

  .tabs {
    display: flex;
    gap: 4px;
    border-bottom: 1px solid var(--line);
    margin-bottom: 16px;
  }

  .tab {
    padding: 8px 14px;
    margin-bottom: -1px;
    border-bottom: 2px solid transparent;
    color: var(--ink-2);
    font-size: 14px;
    font-weight: 500;

    &:hover {
      color: var(--ink);
      text-decoration: none;
    }

    &.on {
      color: var(--ink);
      border-bottom-color: var(--flame);
      font-weight: 600;
    }

    .n {
      color: var(--muted);
      font-weight: 500;
      margin-left: 4px;
    }
  }

  .resolved,
  .back {
    font-size: 12px;
    font-weight: 500;
    padding: 1px 8px;
    border-radius: 999px;
  }

  .resolved {
    background: var(--ok-soft);
    color: var(--ok);
  }

  .back {
    background: var(--warning-soft);
    color: var(--warning);
  }

  .quick {
    display: block;
    margin: 4px 0 0 auto;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--paper);
    padding: 2px 8px;
    font: 500 12px var(--sans);
    color: var(--ink-2);
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.12s ease;

    &:hover {
      border-color: var(--ok);
      color: var(--ok);
    }

    &:focus-visible {
      opacity: 1;
    }
  }

  .row:hover .quick {
    opacity: 1;
  }

  @media (hover: none) {
    .quick {
      opacity: 1;
    }
  }

  .title {
    display: flex;
    gap: 14px;
    align-items: center;
  }

  .connect {
    position: relative;

    > summary {
      list-style: none;
      color: var(--ink);
      font-size: 14px;

      &::-webkit-details-marker {
        display: none;
      }
    }

    &[open] > summary {
      background: var(--cobalt-soft);
      border-color: #c8d5ff;
    }
  }

  .pop {
    position: absolute;
    right: 0;
    top: calc(100% + 8px);
    z-index: 5;
    width: min(640px, 90vw);
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 16px 18px;
    box-shadow: 0 12px 32px rgba(28, 35, 51, 0.14);
  }

  .label {
    display: block;
    font-size: 13px;
    font-weight: 600;
    color: var(--ink-2);
    margin-top: 14px;

    &:first-child {
      margin-top: 0;
    }
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    margin-bottom: 14px;
  }

  .search {
    flex: 1 1 320px;
    min-width: 0;
    padding: 9px 12px 9px 36px;
    border: 1px solid var(--line);
    border-radius: $radius;
    font: 14px var(--sans);
    color: var(--ink);
    background: var(--paper)
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%2377809a' stroke-width='2'%3E%3Ccircle cx='7' cy='7' r='5'/%3E%3Cpath d='m11 11 4 4'/%3E%3C/svg%3E")
      12px 50% no-repeat;
  }

  .search:focus,
  select:focus {
    border-color: var(--cobalt);
    outline: none;
    box-shadow: 0 0 0 3px var(--cobalt-soft);
  }

  select {
    padding: 9px 12px;
    border: 1px solid var(--line);
    border-radius: $radius;
    font: 14px var(--sans);
    color: var(--ink);
    background: var(--paper);
    cursor: pointer;
  }

  .chips {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 11px;
    border: 1px solid var(--line);
    border-radius: 999px;
    font-size: 13px;
    color: var(--ink-2);
    background: var(--paper);

    &:hover {
      text-decoration: none;
      color: var(--ink);
      border-color: #cfd4dd;
    }

    .n {
      color: var(--muted);
    }

    &.on {
      background: var(--ink);
      border-color: var(--ink);
      color: #fff;

      .n {
        color: #c9cfdc;
      }
    }
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--debug);

    &.fatal {
      background: var(--fatal);
    }
    &.error {
      background: var(--error);
    }
    &.warning {
      background: var(--warning);
    }
    &.info {
      background: var(--info);
    }
  }

  .list {
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;

    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
  }

  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 150px 80px 104px;
    gap: 16px;
    align-items: center;
    padding: 0 18px;
    border-left: 3px solid var(--debug);
    border-bottom: 1px solid var(--line-2);
    min-height: 72px;

    &:last-child {
      border-bottom: 0;
    }

    &:hover:not(.head) {
      background: #fafbfc;
    }

    &.fatal {
      border-left-color: var(--fatal);
    }
    &.error {
      border-left-color: var(--error);
    }
    &.warning {
      border-left-color: var(--warning);
    }
    &.info {
      border-left-color: var(--info);
    }

    &.head {
      min-height: 40px;
      background: var(--canvas);
      border-left-color: transparent;
      border-bottom: 1px solid var(--line);
      font-size: 13px;
      color: var(--muted);
      font-weight: 500;
    }

    @include narrow {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 4px 12px;

      &.head,
      .chart {
        display: none;
      }
    }
  }

  .main {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 14px 0;
    color: var(--ink);
    min-width: 0;

    &:hover {
      text-decoration: none;
      color: var(--ink);

      b {
        color: var(--cobalt);
      }
    }
  }

  .headline {
    display: flex;
    gap: 8px;
    align-items: baseline;
    min-width: 0;
    font-size: 15px;

    b {
      font-weight: 650;
      flex: none;
      max-width: 60%;
      @include truncate;
    }
  }

  .value {
    color: var(--ink-2);
    @include truncate;
  }

  .meta {
    display: flex;
    gap: 14px;
    align-items: center;
    font-size: 13px;
    color: var(--muted);
    min-width: 0;
    flex-wrap: wrap;
  }

  .culprit {
    font-size: 12.5px;
    color: var(--ink-2);
    max-width: 520px;
    @include truncate;
  }

  .chart {
    display: flex;
    align-items: center;
  }

  .num,
  .when {
    text-align: right;
  }

  .num {
    font-size: 15px;
  }

  .when {
    font-size: 13px;
    color: var(--ink-2);
  }

  .pager {
    display: flex;
    gap: 14px;
    align-items: center;
    justify-content: center;
    margin-top: 18px;
    font-size: 14px;
  }
</style>
