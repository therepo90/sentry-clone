<script lang="ts">
  import type { MailTestResult } from '../lib/api.models.ts';
  import { errorMessage } from '../lib/forms.ts';

  /** "Send a test e-mail to …" with the result shown inline. */
  let { send, idPrefix, note = '' }: { send: (to: string) => Promise<MailTestResult>; idPrefix: string; note?: string } = $props();
  let to = $state('');
  let busy = $state(false);
  let result = $state<MailTestResult | null>(null);
  let error = $state('');

  async function run(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    busy = true;
    result = null;
    error = '';
    try {
      result = await send(to.trim());
    } catch (err) {
      error = errorMessage(err);
    } finally {
      busy = false;
    }
  }
</script>

<form onsubmit={run}>
  <label class="field" for="{idPrefix}-to">
    <span>Send a test e-mail</span>
    <div class="row">
      <input id="{idPrefix}-to" class="input" type="email" bind:value={to} placeholder="you@example.com" required />
      <button class="btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send test'}</button>
    </div>
    {#if note}<span class="hint">{note}</span>{/if}
  </label>
  {#if result?.ok}
    <p class="notice ok" role="status">Sent to {result.to}. Check the inbox.</p>
  {:else if result}
    <p class="notice bad" role="alert">Not sent: {result.error}</p>
  {:else if error}
    <p class="notice bad" role="alert">{error}</p>
  {/if}
</form>

<style lang="scss">
  .row {
    display: flex;
    gap: 8px;

    input {
      flex: 1;
      min-width: 0;
    }
  }
</style>
