<script lang="ts">
  /** The LightyErrors mark: a torch. `tile` draws it on the dark rounded square (app icon). */
  let { size = 28, tile = true }: { size?: number; tile?: boolean } = $props();
</script>

<svg class="torch" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
  {#if tile}<rect width="32" height="32" rx="8" fill="#1c2333" />{/if}
  <path
    d="M16 3.2c2.9 3.7 6.1 6.3 6.1 9.9a6.1 6.1 0 0 1-12.2 0c0-2.3 1.2-4 2.6-5.2.3 1.6 1.2 2.7 2.3 3.1-.6-2.5.1-5 1.2-7.8z"
    fill="#ff8a1f"
  />
  <path d="M16.1 8.6c1.5 1.9 2.9 3.2 2.9 5a3 3 0 0 1-6 0c0-1.2.6-2.1 1.3-2.8.2.8.6 1.3 1.2 1.6-.2-1.3.1-2.6.6-3.8z" fill="#ffd34d" />
  <path d="M10.6 15.4h10.8l-1.7 3.4h-7.4z" fill={tile ? '#c9cfdc' : '#454f63'} />
  <path d="M13.4 18.8h5.2l-1.3 10.4a.9.9 0 0 1-.9.8h-.8a.9.9 0 0 1-.9-.8z" fill="#b07a45" />
</svg>

<style lang="scss">
  .torch {
    display: block;
    flex: none;
  }
</style>
