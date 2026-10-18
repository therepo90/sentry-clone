<script lang="ts">
  import { link } from '../lib/router.svelte.ts';

  let { items }: { items: { label: string; href?: string }[] } = $props();
</script>

<nav class="crumbs" aria-label="Breadcrumb">
  {#each items as item, i (i)}
    {#if i > 0}<span class="sep" aria-hidden="true">/</span>{/if}
    {#if item.href}<a href={item.href} use:link>{item.label}</a>{:else}<span aria-current="page">{item.label}</span>{/if}
  {/each}
</nav>

<style lang="scss">
  @use '../styles/tokens' as *;

  .crumbs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    margin-bottom: 18px;
    min-width: 0;
  }

  span[aria-current] {
    color: var(--ink);
    font-weight: 600;
    max-width: 420px;
    @include truncate;
  }

  .sep {
    color: var(--line);
  }
</style>
