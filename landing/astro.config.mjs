import { defineConfig } from 'astro/config';

// Static landing page + pricing, served by the API at "/" (landing/dist). The app lives at /app/.
// `site` is a placeholder: the API replaces it with PUBLIC_URL when it serves the pages (canonical URLs, Open Graph,
// sitemap), so one build works on any domain - see StaticSitesController.SITE_PLACEHOLDER.
export default defineConfig({
  site: 'https://lighty-site.invalid',
  output: 'static',
  build: { format: 'directory' },
  server: { port: 4321 },
});
