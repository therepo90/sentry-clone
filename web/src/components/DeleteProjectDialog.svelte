<script lang="ts">
  import { api } from '../lib/api.ts';
  import type { Project } from '../lib/api.models.ts';
  import { errorMessage } from '../lib/forms.ts';

  /** Asks for the slug before a project is deleted for good (native <dialog>: focus trap and Esc for free). */
  let { project, onDeleted }: { project: Project; onDeleted: () => void } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let typed = $state('');
  let busy = $state(false);
  let error = $state('');

  export function open(): void {
    typed = '';
    error = '';
    dialog?.showModal();
  }

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (typed.trim() !== project.slug) return;
    busy = true;
    error = '';
    try {
      await api.deleteProject(project.slug);
      dialog?.close();
      onDeleted();
    } catch (err) {
      error = errorMessage(err);
    } finally {
      busy = false;
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby="delete-project-title">
  <form method="dialog" class="body" onsubmit={submit}>
    <h2 id="delete-project-title">Delete {project.name}?</h2>
    <p class="lede">All its issues and events are deleted too. This cannot be undone. Apps that still use its DSN stop reporting errors.</p>
    {#if error}<p class="notice bad" role="alert">{error}</p>{/if}
    <label class="field" for="dp-slug">
      <span>Type <b class="mono">{project.slug}</b> to confirm</span>
      <input id="dp-slug" class="input mono" bind:value={typed} autocomplete="off" required />
    </label>
    <div class="actions end">
      <button type="button" class="btn" onclick={() => dialog?.close()} disabled={busy}>Cancel</button>
      <button type="submit" class="btn danger" disabled={busy || typed.trim() !== project.slug}>{busy ? 'Deleting…' : 'Delete project'}</button>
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
