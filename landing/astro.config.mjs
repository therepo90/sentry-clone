import { defineConfig } from 'astro/config';

// Static landing page + pricing, served by the API at "/" (landing/dist). The app lives at /app/.
export default defineConfig({
  output: 'static',
  build: { format: 'directory' },
  server: { port: 4321 },
});
