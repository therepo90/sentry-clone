<script lang="ts">
  import CopyField from '../components/CopyField.svelte';
  import Crumbs from '../components/Crumbs.svelte';
  import DeleteProjectDialog from '../components/DeleteProjectDialog.svelte';
  import Loading from '../components/Loading.svelte';
  import ProjectMark from '../components/ProjectMark.svelte';
  import { api } from '../lib/api.ts';
  import type { Project } from '../lib/api.models.ts';
  import { errorMessage } from '../lib/forms.ts';
  import { href, link, navigate } from '../lib/router.svelte.ts';

  let { slug, search }: { slug: string; search: string } = $props();
  let project = $state<Project | null>(null);
  let deleteDialog = $state<DeleteProjectDialog>();
  let loadError = $state<unknown>(null);
  let justCreated = $derived(new URLSearchParams(search).has('created'));

  let name = $state('');
  let busy = $state<'' | 'general' | 'key'>('');
  let notice = $state<{ kind: 'ok' | 'bad'; text: string; section: string } | null>(null);

  function load(p: Project): void {
    project = p;
    name = p.name;
  }

  $effect(() => {
    api.getProject(slug).then(load, (e: unknown) => (loadError = e));
  });

  async function run(section: 'general' | 'key', work: () => Promise<Project>, okText: string): Promise<void> {
    busy = section;
    notice = null;
    try {
      load(await work());
      notice = { kind: 'ok', text: okText, section };
    } catch (err) {
      notice = { kind: 'bad', text: errorMessage(err), section };
    } finally {
      busy = '';
    }
  }

  function saveGeneral(e: SubmitEvent): void {
    e.preventDefault();
    void run('general', () => api.updateProject(slug, { name: name.trim() }), 'Saved.');
  }

  function rotate(): void {
    if (!confirm('Create a new key? The current DSN stops working at once - every app of this project needs the new one.')) return;
    void run('key', () => api.rotateKey(slug), 'New key created. Update the DSN in your apps.');
  }
</script>

<svelte:head><title>Settings - {project?.name ?? slug} - LightyErrors</title></svelte:head>

<Crumbs items={[{ label: 'Projects', href: href('/') }, { label: project?.name ?? slug, href: href(`/projects/${encodeURIComponent(slug)}`) }, { label: 'Settings' }]} />

{#snippet sectionNotice(section: string)}
  {#if notice && notice.section === section}<p class="notice {notice.kind}" role={notice.kind === 'bad' ? 'alert' : 'status'}>{notice.text}</p>{/if}
{/snippet}

{#if !project}
  <Loading error={loadError} />
{:else}
  <div class="page-head">
    <div class="title">
      <ProjectMark slug={project.slug} name={project.name} size="lg" />
      <div>
        <h1>{project.name}</h1>
        <p class="lede">Project settings · <a href={href(`/projects/${encodeURIComponent(project.slug)}`)} use:link>back to the issues</a></p>
      </div>
    </div>
  </div>

  {#if justCreated}
    <p class="notice ok" role="status">Project created. Put the DSN below into your app - the first error appears here within seconds.</p>
  {/if}

  <section class="panel narrow">
    <h2>Connect an app</h2>
    {@render sectionNotice('key')}
    <span class="label">DSN</span>
    <CopyField value={project.dsn} label="DSN" />
    <pre class="code">npm i lighty-errors-client

import &#123; Lighty &#125; from 'lighty-errors-client';

Lighty.init(&#123; dsn: '{project.dsn}', extra: &#123; service: '{project.slug}' &#125; &#125;);
try &#123; work(); &#125; catch (err) &#123; Lighty.captureException(err, &#123; extra: &#123; orderId &#125; &#125;); &#125;
await Lighty.flush(2000);</pre>
    <div class="actions key"><button class="btn danger" type="button" onclick={rotate} disabled={busy === 'key'}>Create a new key</button><span class="hint">The old DSN stops working at once.</span></div>
  </section>

  <section class="panel narrow">
    <h2>General</h2>
    {@render sectionNotice('general')}
    <form onsubmit={saveGeneral}>
      <label class="field" for="ps-name"><span>Name</span><input id="ps-name" class="input" bind:value={name} required maxlength="200" /></label>
      <div class="actions"><button class="btn primary" type="submit" disabled={busy === 'general'}>{busy === 'general' ? 'Saving…' : 'Save'}</button></div>
    </form>
  </section>

  <section class="panel narrow">
    <h2>Alert e-mails</h2>
    <p class="lede small">Who gets alerts and how they are sent is set once for every project in <a href={href('/settings')} use:link>Settings</a>.</p>
  </section>

  <section class="panel narrow">
    <h2>Delete project</h2>
    <div class="actions"><button class="btn danger" type="button" onclick={() => deleteDialog?.open()}>Delete project</button><span class="hint">With all its issues and events, for good.</span></div>
  </section>
  <DeleteProjectDialog bind:this={deleteDialog} {project} onDeleted={() => navigate(href('/'), { replace: true })} />
{/if}

<style lang="scss">
  .title {
    display: flex;
    gap: 14px;
    align-items: center;
  }

  .narrow {
    max-width: 760px;
  }

  h2 {
    margin-bottom: 14px;
  }

  .label {
    display: block;
    font-size: 13px;
    font-weight: 600;
    color: var(--ink-2);
  }

  .key {
    margin-top: 16px;
  }

  .hint {
    font-size: 12.5px;
    color: var(--muted);
  }

  .small {
    font-size: 14px;
    margin: -6px 0 0;
  }

</style>
