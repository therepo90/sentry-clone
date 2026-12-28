<script lang="ts">
  import IssueList from '../components/IssueList.svelte';
  import Loading from '../components/Loading.svelte';
  import { api } from '../lib/api.ts';
  import type { ProjectPage, Session } from '../lib/api.models.ts';
  import { href } from '../lib/router.svelte.ts';

  let { search, session, onChanged }: { search: string; session: Session | null; onChanged: () => void } = $props();
  let reload = $state(0);
  let data = $state<ProjectPage | null>(null);
  let error = $state<unknown>(null);

  $effect(() => {
    const s = search;
    void reload;
    let live = true;
    api.allIssues(s).then(
      (d) => {
        if (!live) return;
        data = d;
        error = null;
      },
      (e: unknown) => live && (error = e),
    );
    return () => (live = false);
  });

  function changed(): void {
    reload += 1;
    onChanged();
  }
</script>

<svelte:head><title>All issues - LightyErrors</title></svelte:head>

{#if !data}
  <Loading {error} />
{:else}
  <div class="page-head">
    <div>
      <h1>All issues</h1>
      <p class="lede">Every project: {data.statusCounts.unresolved} open, {data.statusCounts.resolved} resolved</p>
    </div>
  </div>

  <IssueList {data} base={href('/issues')} {session} onChanged={changed} />
{/if}
