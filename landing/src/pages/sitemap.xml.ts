import type { APIRoute } from 'astro';

/** /sitemap.xml - the public pages; the app (/app/) is not indexed. */
const PAGES = [
  { path: '/', priority: '1.0' },
  { path: '/pricing/', priority: '0.8' },
];

export const GET: APIRoute = ({ site }) => {
  const urls = PAGES.map((p) => `  <url><loc>${new URL(p.path, site).href}</loc><changefreq>monthly</changefreq><priority>${p.priority}</priority></url>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } });
};
