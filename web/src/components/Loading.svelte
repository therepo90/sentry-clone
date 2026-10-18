<script lang="ts">
  import { ApiError } from '../lib/http-api.ts';

  /** Loading / error placeholder shared by the pages. */
  let { error = null }: { error?: unknown } = $props();
  let message = $derived(
    error instanceof ApiError
      ? error.status === 404
        ? 'Not found - it may have been deleted, or the link is wrong.'
        : `The server answered: ${error.message}`
      : error
        ? 'Cannot reach the API. Is the app running?'
        : '',
  );
</script>

{#if error}
  <div class="empty-state" role="alert"><h2>Something is off</h2><p>{message}</p></div>
{:else}
  <div class="loading" aria-busy="true" aria-label="Loading">
    <span></span><span></span><span></span>
  </div>
{/if}

<style lang="scss">
  .loading {
    display: flex;
    flex-direction: column;
    gap: 12px;

    span {
      height: 64px;
      border-radius: 12px;
      background: linear-gradient(90deg, var(--canvas) 0%, var(--line-2) 50%, var(--canvas) 100%);
      background-size: 200% 100%;
      animation: shimmer 1.4s linear infinite;
    }
  }

  @keyframes shimmer {
    from {
      background-position: 200% 0;
    }
    to {
      background-position: -200% 0;
    }
  }
</style>
