<script lang="ts">
  import BarChart from '../components/BarChart.svelte';
  import Loading from '../components/Loading.svelte';
  import ProjectMark from '../components/ProjectMark.svelte';
  import TimeAgo from '../components/TimeAgo.svelte';
  import { api } from '../lib/api.ts';
  import type { Overview, Session } from '../lib/api.models.ts';
  import { num } from '../lib/format.ts';
  import { href, link } from '../lib/router.svelte.ts';

  let { session }: { session: Session | null } = $props();
  let data = $state<Overview | null>(null);
  let error = $state<unknown>(null);

  $effect(() => {
    let live = true;
    api.overview().then(
      (d) => live && (data = d),
      (e: unknown) => live && (error = e),
    );
    return () => (live = false);
  });
</script>

<svelte:head><title>Projects - LightyErrors</title></svelte:head>

<div class="page-head">
  <div>
    <h1>Projects</h1>
    <p class="lede">Events per day over the last {session?.chartDays ?? 14} days.</p>
  </div>
</div>

{#if !data}
  <Loading {error} />
{:else if data.projects.length === 0}
  <div class="empty-state">
    <h2>Create your first project</h2>
    <p>A project is one application that reports errors. Create it with the admin API, then put its DSN into the client.</p>
    <pre class="code">curl -X POST {session?.publicUrl ?? ''}/api/projects \
  -H "Authorization: Bearer $API_SECRET" -H 'Content-Type: application/json' \
  -d '&#123;"slug":"shop","name":"Shop","notifyEmails":["you@example.com"]&#125;'</pre>
  </div>
{:else}
  <div class="grid">
    {#each data.projects as { project, totals, daily } (project.slug)}
      <a class="card" href={href(`/projects/${encodeURIComponent(project.slug)}`)} use:link>
        <div class="head">
          <ProjectMark slug={project.slug} name={project.name} />
          <span><span class="name">{project.name}</span><span class="slug">{project.slug}</span></span>
        </div>
        <BarChart series={daily} firstDay={session?.firstDay ?? 0} height={56} />
        <div class="stats">
          <span><b>{num(totals.issues)}</b> {totals.issues === 1 ? 'issue' : 'issues'}</span>
          <span><b>{num(totals.events)}</b> {totals.events === 1 ? 'event' : 'events'}</span>
          <span class="muted">{#if totals.lastSeen}last <TimeAgo at={totals.lastSeen} />{:else}no events yet{/if}</span>
        </div>
        <div class="mail">{project.notifyEmails.length ? `Alerts to ${project.notifyEmails.join(', ')}` : 'No alert e-mails set'}</div>
      </a>
    {/each}
  </div>
{/if}

<style lang="scss">
  @use '../styles/tokens' as *;

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 16px;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px 20px;
    border: 1px solid var(--line);
    border-radius: 14px;
    color: var(--ink);
    background: var(--paper);
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease;

    &:hover {
      text-decoration: none;
      color: var(--ink);
      border-color: #c9cfda;
      box-shadow: 0 4px 14px rgba(28, 35, 51, 0.07);
    }
  }

  .head {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .name {
    display: block;
    font-weight: 650;
    font-size: 16px;
  }

  .slug {
    display: block;
    color: var(--muted);
    font-size: 13px;
  }

  .stats {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
    font-size: 14px;
    color: var(--ink-2);

    b {
      color: var(--ink);
      font-size: 16px;
    }
  }

  .mail {
    font-size: 13px;
    color: var(--muted);
    border-top: 1px solid var(--line-2);
    padding-top: 12px;
    @include truncate;
  }
</style>
