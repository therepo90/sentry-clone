<script lang="ts">
  import { ago, when } from '../lib/format.ts';

  let { at }: { at: string | null } = $props();
</script>

{#if at}<time datetime={at} title={when(at)}>{ago(at)}</time>{:else}<span class="never">never</span>{/if}

<style>
  .never {
    color: var(--muted);
  }
</style>
