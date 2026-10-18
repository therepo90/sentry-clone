<script lang="ts">
  import type { Level } from '../lib/api.models.ts';

  let { level }: { level: Level } = $props();
</script>

<span class="level {level}">{level}</span>

<style lang="scss">
  .level {
    font-size: 12px;
    font-weight: 600;
    padding: 2px 9px;
    border-radius: 6px;
    background: var(--canvas);
    color: var(--debug);

    &.fatal {
      background: var(--fatal);
      color: #fff;
    }

    &.error {
      background: var(--error-soft);
      color: var(--error);
    }

    &.warning {
      background: var(--warning-soft);
      color: var(--warning);
    }

    &.info {
      background: var(--info-soft);
      color: var(--info);
    }
  }
</style>
