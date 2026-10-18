import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, loadEnv } from 'vite';

// The app is served by the API under /app. `npm run dev` proxies /app/api to a running API (LIGHTY_API_URL,
// default http://localhost:3000); `npm run dev:mock` (mode "mock", .env.mock) needs no API at all.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: '/app/',
    plugins: [svelte()],
    server: {
      port: Number(env.WEB_DEV_PORT || 5173),
      proxy: { '/app/api': { target: env.LIGHTY_API_URL || 'http://localhost:3000', changeOrigin: true } },
    },
    build: { outDir: 'dist', emptyOutDir: true, sourcemap: true },
  };
});
