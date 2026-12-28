<script lang="ts">
  import type { Session } from '../lib/api.models.ts';
  import { api, isMock } from '../lib/api.ts';
  import { href, link, router } from '../lib/router.svelte.ts';
  import ProjectMark from './ProjectMark.svelte';
  import Torch from './Torch.svelte';

  let { session }: { session: Session | null } = $props();

  const STORAGE_KEY = 'lighty.maintenance.open';
  let maintenanceOpen = $state(read());

  function read(): boolean {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  function toggle(e: Event): void {
    maintenanceOpen = (e.currentTarget as HTMLDetailsElement).open;
    try {
      localStorage.setItem(STORAGE_KEY, maintenanceOpen ? '1' : '0');
    } catch {
      // storage blocked: the section just does not remember its state
    }
  }

  let route = $derived(router.route);
  let activeSlug = $derived(route.name === 'project' ? route.slug : null);
  let open = $derived((session?.nav ?? []).reduce((n, p) => n + p.issues, 0));
</script>

<aside class="side">
  <a class="brand" href={href('/')} use:link>
    <Torch size={30} />
    <span>LightyErrors</span>
    {#if isMock}<span class="mock" title="npm run dev:mock - generated data">mock</span>{/if}
  </a>

  <nav aria-label="All issues">
    <a class="item" class:on={route.name === 'issues'} aria-current={route.name === 'issues' ? 'page' : undefined} href={href('/issues')} use:link>
      <span class="label">All issues</span>{#if session}<span class="n">{open}</span>{/if}
    </a>
  </nav>

  <nav aria-label="Projects">
    <a class="head" class:on={route.name === 'overview'} href={href('/')} use:link>Projects</a>
    {#each session?.nav ?? [] as p (p.slug)}
      <a class="item" class:on={activeSlug === p.slug} aria-current={activeSlug === p.slug ? 'page' : undefined} href={href(`/projects/${encodeURIComponent(p.slug)}`)} use:link>
        <ProjectMark slug={p.slug} name={p.name} size="sm" />
        <span class="label">{p.name}</span>
        <span class="n">{p.issues}</span>
      </a>
    {:else}
      <span class="none">{session ? 'No projects yet' : 'Loading…'}</span>
    {/each}
  </nav>

  <nav aria-label="Configuration" class="config">
    <a class="item" class:on={route.name === 'settings'} href={href('/settings')} use:link><span class="label">Settings</span></a>
  </nav>

  <details class="maintenance" open={maintenanceOpen} ontoggle={toggle}>
    <summary>Maintenance</summary>
    <nav aria-label="Maintenance">
      <a class="item" class:on={route.name === 'queue'} href={href('/queue')} use:link><span class="label">Queue</span></a>
      {#if session?.couchUrl}<a class="item" href={session.couchUrl} target="_blank" rel="noopener"><span class="label">CouchDB</span></a>{/if}
      {#if session?.mailUiUrl}<a class="item" href={session.mailUiUrl} target="_blank" rel="noopener"><span class="label">Mail</span></a>{/if}
      <a class="item" href="/health" target="_blank"><span class="label">Health</span></a>
      <a class="item" href="/metrics" target="_blank"><span class="label">Metrics</span></a>
    </nav>
  </details>

  {#if session?.loginRequired}
    <div class="me">
      <span>{session.user}</span>
      <button type="button" class="logout" onclick={() => void api.logout()}>Log out</button>
    </div>
  {/if}
</aside>

<style lang="scss">
  @use '../styles/tokens' as *;

  .side {
    background: var(--canvas);
    border-right: 1px solid var(--line);
    padding: 18px 12px;
    position: sticky;
    top: 0;
    height: 100vh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;

    @include narrow {
      position: static;
      height: auto;
      border-right: 0;
      border-bottom: 1px solid var(--line);
    }
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 8px 6px;
    color: var(--ink);
    font-weight: 700;
    font-size: 17px;
    letter-spacing: -0.02em;

    &:hover {
      text-decoration: none;
      color: var(--ink);
    }
  }

  .mock {
    font-size: 11px;
    font-weight: 600;
    color: var(--flame);
    background: var(--flame-soft);
    border-radius: 999px;
    padding: 0 7px;
  }

  nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .head {
    padding: 6px 10px;
    color: var(--ink-2);
    font-weight: 600;
    font-size: 13px;
    border-radius: 6px;

    &.on,
    &:hover {
      background: var(--paper);
      color: var(--ink);
      text-decoration: none;
    }
  }

  .item {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 6px 10px;
    border-radius: 6px;
    color: var(--ink-2);
    font-size: 14px;
    position: relative;

    &:hover {
      background: var(--paper);
      color: var(--ink);
      text-decoration: none;
    }

    &.on {
      background: var(--paper);
      color: var(--ink);
      font-weight: 600;
      box-shadow: var(--shadow);

      &::before {
        content: '';
        position: absolute;
        left: -12px;
        top: 7px;
        bottom: 7px;
        width: 3px;
        border-radius: 0 3px 3px 0;
        background: var(--flame);
      }
    }
  }

  .label {
    flex: 1;
    min-width: 0;
    @include truncate;
  }

  .n {
    font-size: 12px;
    color: var(--muted);
  }

  .none {
    padding: 6px 10px;
    font-size: 13px;
    color: var(--muted);
  }

  .config {
    border-top: 1px solid var(--line);
    padding-top: 12px;
  }

  .me {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 10px 10px 0;
    border-top: 1px solid var(--line);
    font-size: 13px;
    color: var(--muted);
  }

  .logout {
    border: 0;
    background: none;
    padding: 0;
    font: 500 13px var(--sans);
    color: var(--cobalt);
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }

  .maintenance {
    margin-top: auto;
    border-top: 1px solid var(--line);
    padding-top: 12px;

    summary {
      padding: 6px 10px;
      color: var(--ink-2);
      font-weight: 600;
      font-size: 13px;
      border-radius: 6px;
      list-style: none;
      display: flex;
      align-items: center;
      gap: 8px;

      &::-webkit-details-marker {
        display: none;
      }

      &::before {
        content: '';
        width: 6px;
        height: 6px;
        border-right: 1.5px solid currentColor;
        border-bottom: 1.5px solid currentColor;
        transform: rotate(-45deg);
        transition: transform 0.15s ease;
      }

      &:hover {
        background: var(--paper);
        color: var(--ink);
      }
    }

    &[open] summary::before {
      transform: rotate(45deg);
    }

    nav {
      margin-top: 4px;
    }
  }
</style>
