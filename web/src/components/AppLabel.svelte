<script lang="ts">
  import { hue } from '../lib/format.ts';
  import { link } from '../lib/router.svelte.ts';

  /** Name of the application that reported something; a click filters the list by it. */
  let { app, to, on = false, count = null }: { app: string; to: string; on?: boolean; count?: number | null } = $props();
</script>

<a class="app" class:on style:--h={hue(app)} href={to} title={on ? 'Show every app' : `Show only ${app}`} use:link>{app}{#if count !== null}<span class="n">{count}</span>{/if}</a>

<style lang="scss">
  @use '../styles/tokens' as *;

  .app {
    --h: 220;
    display: inline-block;
    flex: none;
    max-width: 240px;
    padding: 2px 9px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: hsl(var(--h) 70% 94%);
    color: hsl(var(--h) 55% 30%);
    font-size: 12.5px;
    font-weight: 600;
    @include truncate;

    &:hover {
      text-decoration: none;
      border-color: hsl(var(--h) 50% 65%);
    }

    &.on {
      background: hsl(var(--h) 50% 32%);
      color: #fff;
    }
  }

  .n {
    margin-left: 6px;
    font-weight: 500;
    opacity: 0.75;
  }
</style>
