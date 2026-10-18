<script lang="ts">
  let { value, label }: { value: string; label: string } = $props();
  let copied = $state(false);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch {
      // clipboard blocked (http, permissions): the field is selectable anyway
    }
  }
</script>

<div class="copy">
  <input readonly {value} aria-label={label} onfocus={(e) => e.currentTarget.select()} />
  <button type="button" class="btn" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
</div>

<style lang="scss">
  .copy {
    display: flex;
    gap: 8px;
    margin-top: 6px;
  }

  input {
    flex: 1;
    min-width: 0;
    font: 13px var(--mono);
    padding: 7px 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--canvas);
    color: var(--ink);
  }
</style>
