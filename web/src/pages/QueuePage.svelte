<script lang="ts">
  import Crumbs from '../components/Crumbs.svelte';
  import Loading from '../components/Loading.svelte';
  import TimeAgo from '../components/TimeAgo.svelte';
  import { api } from '../lib/api.ts';
  import type { QueuePage } from '../lib/api.models.ts';
  import { num } from '../lib/format.ts';

  const STATES = ['created', 'retry', 'active', 'completed', 'failed', 'cancelled'] as const;
  let data = $state<QueuePage | null>(null);
  let error = $state<unknown>(null);

  $effect(() => {
    let live = true;
    api.queue().then(
      (d) => live && (data = d),
      (e: unknown) => live && (error = e),
    );
    return () => (live = false);
  });

  let names = $derived(data ? [...new Set([...data.queues, ...data.counts.map((c) => c.queue)])] : []);
  const count = (q: string, s: string) => data?.counts.find((c) => c.queue === q && c.state === s)?.count ?? 0;
</script>

<svelte:head><title>Queue - LightyErrors</title></svelte:head>

<Crumbs items={[{ label: 'Maintenance' }, { label: 'Queue' }]} />

<div class="page-head">
  <div>
    <h1>Queue</h1>
    <p class="lede">Reports wait in pg-boss until a worker stores them; alert e-mails go through the second queue. Finished jobs are archived and deleted after JOB_ARCHIVE_DAYS.</p>
  </div>
</div>

{#if !data}
  <Loading {error} />
{:else}
  <div class="queues">
    {#each names as q (q)}
      <section class="panel">
        <h3>{q}</h3>
        <div class="states">
          {#each STATES as s (s)}
            <div class="state {s}" class:zero={count(q, s) === 0}><span class="n">{num(count(q, s))}</span><span class="l">{s}</span></div>
          {/each}
        </div>
      </section>
    {/each}
  </div>

  <h2 class="section">Retrying and failed jobs</h2>
  {#if data.problems.length === 0}
    <div class="empty-state"><p>No job is retrying or failed.</p></div>
  {:else}
    <ul class="problems">
      {#each data.problems as j (j.id)}
        <li>
          <div class="head">
            <span class="pill {j.state}">{j.state}</span><b>{j.queue}</b>
            <span class="muted">{j.retryCount} {j.retryCount === 1 ? 'retry' : 'retries'}, created <TimeAgo at={j.createdOn} /></span>
            <code class="muted id">{j.id}</code>
          </div>
          <pre class="code wrap err">{j.error || '(no error recorded)'}</pre>
        </li>
      {/each}
    </ul>
  {/if}
{/if}

<style lang="scss">
  @use '../styles/tokens' as *;

  .queues {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(420px, 1fr));
    gap: 16px;

    @include narrow {
      grid-template-columns: 1fr;
    }
  }

  .states {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 8px;

    @include narrow {
      grid-template-columns: repeat(3, 1fr);
    }
  }

  .state {
    display: flex;
    flex-direction: column;
    padding: 10px;
    border-radius: 8px;
    background: var(--canvas);

    &.zero {
      opacity: 0.55;
    }

    &.failed:not(.zero) {
      background: var(--error-soft);
      color: var(--error);
    }

    &.retry:not(.zero) {
      background: var(--warning-soft);
      color: var(--warning);
    }

    &.active:not(.zero) {
      background: var(--cobalt-soft);
      color: var(--cobalt);
    }
  }

  .n {
    font-size: 16px;
    font-weight: 650;
  }

  .l {
    font-size: 12px;
    color: var(--muted);
  }

  .section {
    margin: 28px 0 12px;
  }

  .problems {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;

    li {
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 12px 14px;
    }
  }

  .head {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
    font-size: 14px;
  }

  .id {
    font-size: 12px;
  }

  .pill {
    font-size: 12px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 6px;

    &.failed {
      background: var(--error-soft);
      color: var(--error);
    }

    &.retry {
      background: var(--warning-soft);
      color: var(--warning);
    }
  }

  .err {
    color: var(--fatal);
    max-height: 220px;
  }
</style>
