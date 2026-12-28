<script lang="ts">
  import CopyField from '../components/CopyField.svelte';
  import Crumbs from '../components/Crumbs.svelte';
  import IssueList from '../components/IssueList.svelte';
  import Loading from '../components/Loading.svelte';
  import ProjectMark from '../components/ProjectMark.svelte';
  import { api } from '../lib/api.ts';
  import type { ProjectPage, Session } from '../lib/api.models.ts';
  import { href, link } from '../lib/router.svelte.ts';

  let { slug, search, session, onChanged }: { slug: string; search: string; session: Session | null; onChanged: () => void } = $props();
  let reload = $state(0);
  let data = $state<ProjectPage | null>(null);
  let error = $state<unknown>(null);

  // filters live in the URL (?q=&app=&level=&sort=&page=), so they survive reloads and can be shared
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

  function changed(): void {
    reload += 1;
    onChanged();
  }
</script>

<svelte:head><title>{data?.project?.name ?? slug} - LightyErrors</title></svelte:head>

<Crumbs items={[{ label: 'Projects', href: href('/') }, { label: data?.project?.name ?? slug }]} />

{#if !data?.project}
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

Lighty.init(&#123; dsn: '{p.dsn}', app: 'my-app' &#125;);
try &#123; work(); &#125; catch (err) &#123; Lighty.captureException(err, &#123; extra: &#123; orderId &#125; &#125;); &#125;
await Lighty.flush(2000);</pre>
        <span class="label">Plain HTTP</span>
        <pre class="code">curl -X POST {session?.publicUrl ?? ''}/api/projects/{p.slug}/events \
  -H 'X-Project-Key: {p.key}' -H 'Content-Type: application/json' \
  -d '&#123;"app":"my-app","exception":&#123;"type":"TypeError","value":"x is undefined"&#125;&#125;'</pre>
      </div>
    </details>
    </div>
  </div>

  <IssueList {data} base={href(`/projects/${encodeURIComponent(slug)}`)} {session} onChanged={changed} />
{/if}

<style lang="scss">
  @use '../styles/tokens' as *;

  .head-actions {
    display: flex;
    gap: 8px;
    align-items: flex-start;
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
</style>
