<script lang="ts">
  import LoginPage from './components/LoginPage.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import { api } from './lib/api.ts';
  import type { Session } from './lib/api.models.ts';
  import { auth } from './lib/auth.svelte.ts';
  import { when } from './lib/format.ts';
  import { router } from './lib/router.svelte.ts';
  import AllIssuesPage from './pages/AllIssuesPage.svelte';
  import IssuePage from './pages/IssuePage.svelte';
  import NotFound from './pages/NotFound.svelte';
  import OverviewPage from './pages/OverviewPage.svelte';
  import ProjectPage from './pages/ProjectPage.svelte';
  import ProjectSettingsPage from './pages/ProjectSettingsPage.svelte';
  import QueuePage from './pages/QueuePage.svelte';
  import SettingsPage from './pages/SettingsPage.svelte';

  let session = $state<Session | null>(null);
  let route = $derived(router.route);
  /** Bumped after login and after changes that affect the sidebar (new project, resolve). */
  let refresh = $state(0);

  // the sidebar (projects, open issue counts) reloads on every navigation
  $effect(() => {
    void router.pathname;
    void refresh;
    if (auth.loggedIn === false) return;
    api.session().then(
      (s) => {
        session = s;
        auth.loggedIn = true;
      },
      () => {}, // 401 flips auth.loggedIn (login form); other errors are shown by the pages
    );
  });

  const changed = () => (refresh += 1);
</script>

{#if auth.loggedIn === false}
  <LoginPage onLoggedIn={changed} />
{:else}
  <div class="app">
    <Sidebar {session} />
    <main class="main">
      <header class="topbar">
        <span class="where">LightyErrors</span>
        {#if session}<span class="updated" title={session.generatedAt}>Updated {when(session.generatedAt)}</span>{/if}
      </header>
      <div class="content">
        {#if auth.loggedIn === null}
          <!-- waiting for /session -->
        {:else if route.name === 'overview'}
          <OverviewPage {session} onChanged={changed} />
        {:else if route.name === 'project'}
          {#key route.slug}<ProjectPage slug={route.slug} search={router.search} {session} onChanged={changed} />{/key}
        {:else if route.name === 'project-settings'}
          {#key route.slug}<ProjectSettingsPage slug={route.slug} search={router.search} />{/key}
        {:else if route.name === 'issues'}
          <AllIssuesPage search={router.search} {session} onChanged={changed} />
        {:else if route.name === 'issue'}
          {#key route.issueId}<IssuePage issueId={route.issueId} search={router.search} {session} onChanged={changed} />{/key}
        {:else if route.name === 'settings'}
          <SettingsPage />
        {:else if route.name === 'queue'}
          <QueuePage />
        {:else}
          <NotFound />
        {/if}
      </div>
    </main>
  </div>
{/if}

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
