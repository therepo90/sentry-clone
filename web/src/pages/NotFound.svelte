<script lang="ts">
  import { href, link } from '../lib/router.svelte.ts';
</script>

<div class="empty-state">
  <h2>This page does not exist</h2>
  <p><a href={href('/')} use:link>Go to your projects</a></p>
</div>
