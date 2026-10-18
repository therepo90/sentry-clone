<script lang="ts">
  import type { NotificationStatus } from '../lib/api.models.ts';
  import { mailLabel } from '../lib/format.ts';

  let { status }: { status: NotificationStatus } = $props();
</script>

<span class="mail {status}" title="Alert e-mail: {status}">{mailLabel[status]}</span>

<style lang="scss">
  .mail {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    font-weight: 500;
    padding: 1px 8px;
    border-radius: 999px;
    white-space: nowrap;

    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
    }

    &.sent {
      background: var(--ok-soft);
      color: var(--ok);
    }

    &.pending {
      background: var(--warning-soft);
      color: var(--warning);
    }

    &.failed {
      background: var(--error-soft);
      color: var(--error);
    }

    &.skipped {
      background: var(--canvas);
      color: var(--muted);
    }
  }
</style>
