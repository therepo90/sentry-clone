<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { api } from '../lib/api.ts';
  import { LEVELS, type BulkAction, type IssueQuery, type IssueStatus, type IssueStatusFilter, type ProjectPage, type Session } from '../lib/api.models.ts';
  import { errorMessage } from '../lib/forms.ts';
  import { num, splitTitle } from '../lib/format.ts';
  import { href, link, navigate } from '../lib/router.svelte.ts';
  import AppLabel from './AppLabel.svelte';
  import BarChart from './BarChart.svelte';
  import MailBadge from './MailBadge.svelte';
  import TimeAgo from './TimeAgo.svelte';

  /** Issues with filters (kept in the URL), a selection and actions on it: the page of a project and "All issues". */
  let { data, base, session, onChanged }: { data: ProjectPage; base: string; session: Session | null; onChanged: () => void } = $props();

  /** Issues in one request: deleting takes long when an issue has thousands of events. */
  const CHUNK: Record<BulkAction, number> = { resolve: 100, reopen: 100, delete: 1 };

  const selected = new SvelteSet<string>();
  let typed = $state<string | null>(null);
  let resolving = $state<string | null>(null);
  let busy = $state(false);
  let progress = $state('');
  let actionError = $state('');
  let confirmation: HTMLDialogElement | undefined = $state();

  let pageIds = $derived(data.rows.map((r) => r.issue.issueId));
  let filtered = $derived(Boolean(data.query.q || data.query.level || data.query.app));

  // another filter or a reload: what is not on the list any more must not stay selected
  $effect(() => {
    const matching = new Set(data.matchingIds);
    for (const id of [...selected]) if (!matching.has(id)) selected.delete(id);
  });

  const projectName = (slug: string) => session?.nav.find((p) => p.slug === slug)?.name ?? slug;

  function select(ids: string[]): void {
    for (const id of ids) selected.add(id);
  }

  function urlFor(patch: Partial<IssueQuery>): string {
    const q: IssueQuery = { ...data.query, page: 1, ...patch };
    const params = new URLSearchParams();
    if (q.q) params.set('q', q.q);
    if (q.app) params.set('app', q.app);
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
      onChanged();
    } catch {
      // the list stays as it is; the issue page shows errors in detail
    } finally {
      resolving = null;
    }
  }

  async function run(action: BulkAction): Promise<void> {
    const ids = [...selected];
    busy = true;
    actionError = '';
    try {
      for (let i = 0; i < ids.length; i += CHUNK[action]) {
        if (ids.length > CHUNK[action]) progress = `${i} of ${ids.length} done`;
        await api.bulk(action, ids.slice(i, i + CHUNK[action]));
      }
      selected.clear();
    } catch (err) {
      actionError = errorMessage(err);
    } finally {
      busy = false;
      progress = '';
      onChanged();
    }
  }

  function onSearch(e: SubmitEvent): void {
    e.preventDefault();
    navigate(urlFor({ q: (typed ?? data.query.q).trim() }), { replace: true });
  }
</script>

<nav class="tabs" aria-label="Issue status">
  {#each [['unresolved', 'Unresolved', data.statusCounts.unresolved], ['resolved', 'Resolved', data.statusCounts.resolved], ['all', 'All', data.total]] as [value, label, n] (value)}
    <a class="tab" class:on={data.query.status === value} aria-current={data.query.status === value ? 'page' : undefined} href={urlFor({ status: value as IssueStatusFilter, level: '', app: '' })} use:link>{label} <span class="n">{n}</span></a>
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
    {#each data.appCounts as { app, count } (app)}
      <AppLabel {app} {count} on={data.query.app === app} to={urlFor({ app: data.query.app === app ? '' : app })} />
    {/each}
    {#each LEVELS.filter((l) => data.levelCounts[l]) as level (level)}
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
      <p>{#if data.project}Open "Connect an app", put{:else}Open a project, put{/if} the DSN into the client and call <code>Lighty.captureException(err)</code>.</p>
    {:else if data.query.status === 'unresolved' && !filtered}
      <h2>All clear</h2>
      <p>Every issue is resolved. If one comes back, it reopens here and you get an e-mail.</p>
    {:else if data.query.status === 'resolved' && !filtered}
      <h2>Nothing resolved yet</h2>
      <p>Resolve an issue once it is fixed; it moves here.</p>
    {:else}
      <h2>Nothing matches</h2>
      <p><a href={base} use:link onclick={() => (typed = null)}>Clear the filters</a> to see all {data.total} issues.</p>
    {/if}
  </div>
{:else}
  {#if selected.size}
    <div class="bulk" role="toolbar" aria-label="Actions on selected issues">
      <b>{selected.size} selected</b>
      {#if selected.size < data.matchingIds.length}<button class="plain" type="button" disabled={busy} onclick={() => select(data.matchingIds)}>Select all {data.matchingIds.length}</button>{/if}
      <button class="plain" type="button" disabled={busy} onclick={() => selected.clear()}>Clear</button>
      <span class="gap"></span>
      {#if progress}<span class="muted" role="status">{progress}</span>{/if}
      {#if data.query.status !== 'resolved'}<button class="btn" type="button" disabled={busy} onclick={() => void run('resolve')}>Resolve</button>{/if}
      {#if data.query.status !== 'unresolved'}<button class="btn" type="button" disabled={busy} onclick={() => void run('reopen')}>Reopen</button>{/if}
      <button class="btn danger" type="button" disabled={busy} onclick={() => confirmation?.showModal()}>Delete</button>
    </div>
  {/if}
  {#if actionError}<p class="notice bad" role="alert">{actionError}</p>{/if}
  <div class="list">
    <div class="row head">
      <input type="checkbox" aria-label="Select all issues on this page" checked={pageIds.every((id) => selected.has(id))} indeterminate={pageIds.some((id) => selected.has(id)) && !pageIds.every((id) => selected.has(id))} disabled={busy} onchange={(e) => (e.currentTarget.checked ? select(pageIds) : pageIds.forEach((id) => selected.delete(id)))} />
      <span>Issue</span><span class="chart">Last {session?.chartDays ?? 14} days</span><span class="num">Events</span><span class="when">Last seen</span>
    </div>
    <ul>
      {#each data.rows as { issue, stats, daily } (issue.issueId)}
        {@const [type, value] = splitTitle(issue.title)}
        <li class="row {issue.level}" class:selected={selected.has(issue.issueId)}>
          <input type="checkbox" aria-label="Select {issue.title}" checked={selected.has(issue.issueId)} disabled={busy} onchange={(e) => (e.currentTarget.checked ? selected.add(issue.issueId) : selected.delete(issue.issueId))} />
          <div class="cell">
          {#if issue.app || !data.project}
            <div class="labels">
              {#if issue.app}<AppLabel app={issue.app} on={data.query.app === issue.app} to={urlFor({ app: data.query.app === issue.app ? '' : issue.app })} />{/if}
              {#if !data.project}<a class="project" href={href(`/projects/${encodeURIComponent(issue.projectSlug)}`)} use:link>{projectName(issue.projectSlug)}</a>{/if}
            </div>
          {/if}
          <a class="main" href={href(`/issues/${encodeURIComponent(issue.issueId)}`)} use:link>
            <span class="headline"><b>{type}</b>{#if value}<span class="value">{value}</span>{/if}</span>
            <span class="meta">
              {#if issue.culprit}<code class="culprit">{issue.culprit}</code>{/if}
              <span>first seen <TimeAgo at={stats.firstSeen} /></span>
              <MailBadge status={issue.notification.status} />
              {#if issue.status === 'resolved'}<span class="resolved">resolved</span>{:else if issue.regressions > 0}<span class="back" title="Came back after being resolved">back ×{issue.regressions}</span>{/if}
            </span>
          </a>
          </div>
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

<dialog bind:this={confirmation} aria-labelledby="delete-title">
  <h2 id="delete-title">Delete {selected.size} {selected.size === 1 ? 'issue' : 'issues'}?</h2>
  <p>Their events, stack traces and logs are deleted too. This cannot be undone. If an error happens again, it comes back as a new issue.</p>
  <div class="dialog-actions">
    <button class="btn" type="button" onclick={() => confirmation?.close()}>Cancel</button>
    <button class="btn danger" type="button" onclick={() => (confirmation?.close(), void run('delete'))}>Delete</button>
  </div>
</dialog>

<style lang="scss">
  @use '../styles/tokens' as *;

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
    align-items: center;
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
    grid-template-columns: 16px minmax(0, 1fr) 150px 80px 104px;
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

    &.selected {
      background: var(--cobalt-soft);
    }

    input {
      margin: 0;
      width: 16px;
      height: 16px;
      cursor: pointer;
      accent-color: var(--cobalt);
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
      grid-template-columns: 16px minmax(0, 1fr) auto;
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

  .cell {
    min-width: 0;
  }

  .labels {
    display: flex;
    gap: 8px;
    align-items: center;
    padding-top: 12px;

    + .main {
      padding-top: 6px;
    }
  }

  .project {
    font-size: 13px;
    color: var(--muted);
  }

  .bulk {
    position: sticky;
    top: 8px;
    z-index: 4;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    margin-bottom: 10px;
    padding: 8px 12px 8px 18px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--paper);
    box-shadow: 0 6px 20px rgba(28, 35, 51, 0.12);
    font-size: 14px;
  }

  .gap {
    flex: 1;
  }

  .plain {
    border: 0;
    padding: 4px;
    background: none;
    font: 500 14px var(--sans);
    color: var(--cobalt);
    cursor: pointer;
  }

  dialog {
    border: 0;
    border-radius: 16px;
    padding: 24px;
    width: min(460px, calc(100vw - 32px));
    box-shadow: 0 24px 70px rgba(28, 35, 51, 0.25);
    color: var(--ink);

    &::backdrop {
      background: rgba(14, 19, 34, 0.45);
    }

    h2 {
      margin: 0 0 8px;
    }
  }

  .dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 20px;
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
