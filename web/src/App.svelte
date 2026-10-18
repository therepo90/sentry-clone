<script lang="ts">
  import Sidebar from './components/Sidebar.svelte';
  import { api } from './lib/api.ts';
  import type { Session } from './lib/api.models.ts';
  import { when } from './lib/format.ts';
  import { router } from './lib/router.svelte.ts';
  import IssuePage from './pages/IssuePage.svelte';
  import NotFound from './pages/NotFound.svelte';
  import OverviewPage from './pages/OverviewPage.svelte';
  import ProjectPage from './pages/ProjectPage.svelte';
  import QueuePage from './pages/QueuePage.svelte';

  let session = $state<Session | null>(null);
  let route = $derived(router.route);

  // refresh the sidebar (issue counts) on every navigation
  $effect(() => {
    void router.pathname;
    api.session().then(
      (s) => (session = s),
      () => {}, // pages show the error; the sidebar keeps the last data
    );
  });
</script>

<div class="app">
  <Sidebar {session} />
  <main class="main">
    <header class="topbar">
      <span class="where">LightyErrors</span>
      {#if session}<span class="updated" title={session.generatedAt}>Updated {when(session.generatedAt)}</span>{/if}
    </header>
    <div class="content">
      {#if route.name === 'overview'}
        <OverviewPage {session} />
      {:else if route.name === 'project'}
        {#key route.slug}<ProjectPage slug={route.slug} search={router.search} {session} />{/key}
      {:else if route.name === 'issue'}
        {#key route.issueId}<IssuePage issueId={route.issueId} search={router.search} {session} />{/key}
      {:else if route.name === 'queue'}
        <QueuePage />
      {:else}
        <NotFound />
      {/if}
    </div>
  </main>
</div>

<style lang="scss">
  @use './styles/tokens' as *;

  .app {
    display: grid;
    grid-template-columns: 248px minmax(0, 1fr);
    min-height: 100vh;

    @include narrow {
      grid-template-columns: 1fr;
    }
  }

  .main {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .topbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    padding: 14px 32px;
    border-bottom: 1px solid var(--line-2);
    font-size: 13px;
    color: var(--muted);

    @include narrow {
      padding: 12px 16px;
    }
  }

  .where {
    font-weight: 600;
    color: var(--ink-2);
  }

  .content {
    padding: 28px 32px 56px;
    max-width: 1360px;
    width: 100%;

    @include narrow {
      padding: 20px 16px 40px;
    }
  }
</style>
