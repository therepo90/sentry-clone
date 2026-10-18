<script lang="ts">
  import type { StackFrame } from '../lib/api.models.ts';

  /** Frames top first. In-app frames are shown; runs of library frames fold into one expandable row. */
  let { frames }: { frames: StackFrame[] } = $props();

  type Group = { kind: 'frame'; frame: StackFrame; top: boolean } | { kind: 'library'; frames: StackFrame[] };

  let groups = $derived.by(() => {
    const out: Group[] = [];
    let lib: StackFrame[] = [];
    const flush = () => {
      if (lib.length) out.push({ kind: 'library', frames: lib });
      lib = [];
    };
    frames.forEach((frame, i) => {
      if (!frame.inApp && i > 0) {
        lib.push(frame);
        return;
      }
      flush();
      out.push({ kind: 'frame', frame, top: i === 0 });
    });
    flush();
    return out;
  });
</script>

{#snippet row(f: StackFrame, top: boolean)}
  <li class="frame" class:in-app={f.inApp} class:lib={!f.inApp} class:top>
    <span class="fn">{f.fn}</span>
    <span class="file">{f.file}{#if f.line !== null}<span class="pos">:{f.line}{f.column !== null ? `:${f.column}` : ''}</span>{/if}</span>
    {#if f.code}<code class="src">{f.code}</code>{/if}
  </li>
{/snippet}

<ol class="frames">
  {#each groups as g, i (i)}
    {#if g.kind === 'frame'}
      {@render row(g.frame, g.top)}
    {:else}
      <li class="fold">
        <details>
          <summary>{g.frames.length} library {g.frames.length === 1 ? 'frame' : 'frames'}</summary>
          <ol>
            {#each g.frames as f, j (j)}{@render row(f, false)}{/each}
          </ol>
        </details>
      </li>
    {/if}
  {/each}
</ol>

<style lang="scss">
  @use '../styles/tokens' as *;

  .frames {
    list-style: none;
    margin: 0;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 10px;
    overflow: hidden;
  }

  ol ol {
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--line-2);
  }

  .frame {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: baseline;
    padding: 10px 14px;
    border-bottom: 1px solid var(--line-2);
    @include mono;

    &.in-app {
      background: var(--paper);
    }

    &.top {
      background: var(--cobalt-soft);
      box-shadow: inset 3px 0 0 var(--cobalt);
    }

    &.lib {
      background: var(--canvas);

      .fn,
      .file {
        color: var(--muted);
      }
    }
  }

  li:last-child {
    border-bottom: 0;
  }

  .fn {
    font-weight: 500;
    color: var(--ink);
  }

  .file {
    color: var(--ink-2);
    word-break: break-all;
  }

  .pos {
    color: var(--muted);
  }

  .src {
    flex-basis: 100%;
    background: var(--canvas);
    border-radius: 6px;
    padding: 4px 8px;
  }

  .fold {
    background: var(--canvas);
    border-bottom: 1px solid var(--line-2);

    summary {
      padding: 8px 14px;
      color: var(--muted);
    }
  }
</style>
