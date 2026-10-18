<script lang="ts">
  import { api } from '../lib/api.ts';
  import type { Project } from '../lib/api.models.ts';
  import { errorMessage, fieldProblems, problemsFor, slugify } from '../lib/forms.ts';
  import type { FieldProblem } from '../lib/http-api.ts';

  /** "New project" dialog (native <dialog>: focus trap and Esc for free). */
  let { onCreated }: { onCreated: (p: Project) => void } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let name = $state('');
  let slug = $state('');
  let slugTouched = $state(false);
  let busy = $state(false);
  let error = $state('');
  let problems = $state<FieldProblem[]>([]);

  let effectiveSlug = $derived(slugTouched ? slug : slugify(name));

  export function open(): void {
    name = '';
    slug = '';
    slugTouched = false;
    error = '';
    problems = [];
    dialog?.showModal();
  }

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    busy = true;
    error = '';
    problems = [];
    try {
      const project = await api.createProject({ slug: effectiveSlug, name: name.trim() || effectiveSlug });
      dialog?.close();
      onCreated(project);
    } catch (err) {
      problems = fieldProblems(err);
      error = problems.length ? '' : errorMessage(err);
    } finally {
      busy = false;
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby="new-project-title">
  <form method="dialog" class="body" onsubmit={submit}>
    <h2 id="new-project-title">New project</h2>
    <p class="lede">One project per application. You get its DSN right after creating it.</p>
    {#if error}<p class="notice bad" role="alert">{error}</p>{/if}
    <label class="field" for="np-name">
      <span>Name</span>
      <input id="np-name" class="input" bind:value={name} placeholder="Web shop" required maxlength="200" />
    </label>
    <label class="field" for="np-slug">
      <span>Slug</span>
      <input
        id="np-slug"
        class="input mono"
        class:invalid={problemsFor(problems, 'slug').length}
        value={effectiveSlug}
        oninput={(e) => {
          slugTouched = true;
          slug = e.currentTarget.value;
        }}
        placeholder="web-shop"
        required
      />
      <span class="hint">Used in the DSN and URLs: lowercase letters, digits and "-".</span>
      {#each problemsFor(problems, 'slug') as m (m)}<span class="error">{m}</span>{/each}
    </label>
    <div class="actions end">
      <button type="button" class="btn" onclick={() => dialog?.close()}>Cancel</button>
      <button type="submit" class="btn primary" disabled={busy || !effectiveSlug}>{busy ? 'Creating…' : 'Create project'}</button>
    </div>
  </form>
</dialog>

<style lang="scss">
  dialog {
    border: 0;
    border-radius: 16px;
    padding: 0;
    width: min(520px, calc(100vw - 32px));
    box-shadow: 0 24px 70px rgba(28, 35, 51, 0.25);
    color: var(--ink);

    &::backdrop {
      background: rgba(14, 19, 34, 0.45);
    }
  }

  .body {
    padding: 24px;
  }

  h2 {
    font-size: 20px;
  }

  .lede {
    margin: 6px 0 18px;
  }

  .end {
    justify-content: flex-end;
  }
</style>
