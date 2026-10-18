<script lang="ts">
  import { hue } from '../lib/format.ts';

  let { slug, name, size = 'md' }: { slug: string; name: string; size?: 'sm' | 'md' | 'lg' } = $props();
</script>

<span class="mark {size}" style:--h={hue(slug)} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>

<style lang="scss">
  .mark {
    --h: 220;
    display: inline-grid;
    place-items: center;
    flex: none;
    width: 30px;
    height: 30px;
    border-radius: 8px;
    background: hsl(var(--h) 70% 94%);
    color: hsl(var(--h) 55% 32%);
    font-weight: 700;
    font-size: 14px;

    &.sm {
      width: 20px;
      height: 20px;
      border-radius: 5px;
      font-size: 11px;
    }

    &.lg {
      width: 46px;
      height: 46px;
      border-radius: 12px;
      font-size: 20px;
    }
  }
</style>
