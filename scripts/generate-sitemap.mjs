import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDirectory = path.join(root, 'dist', 'ron-map-app');
const routesFile = path.join(distDirectory, 'prerendered-routes.json');
const outputFile = path.join(distDirectory, 'browser', 'sitemap.xml');

if (!fs.existsSync(routesFile)) {
  throw new Error(`Prerendered routes file not found: ${routesFile}`);
}

const prerendered = JSON.parse(fs.readFileSync(routesFile, 'utf8'));
const routes = new Set(Object.keys(prerendered.routes ?? {}));
const mapRoutes = [...routes]
  .filter(route => route.startsWith('/map/'))
  .sort((a, b) => a.localeCompare(b));
const orderedRoutes = ['/', '/about', ...mapRoutes].filter(route => routes.has(route));
const lastmod = new Date().toISOString().slice(0, 10);

function escapeXml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function metadataFor(route) {
  if (route === '/') return { changefreq: 'weekly', priority: '1.0' };
  if (route === '/map' || route.startsWith('/map/')) return { changefreq: 'monthly', priority: '0.9' };
  return { changefreq: 'monthly', priority: '0.8' };
}

const entries = orderedRoutes.map(route => {
  const { changefreq, priority } = metadataFor(route);
  return [
    '  <url>',
    `    <loc>${escapeXml(`https://readyormaps.com${route}`)}</loc>`,
    `    <lastmod>${lastmod}</lastmod>`,
    `    <changefreq>${changefreq}</changefreq>`,
    `    <priority>${priority}</priority>`,
    '  </url>'
  ].join('\n');
});

fs.mkdirSync(path.dirname(outputFile), { recursive: true });
fs.writeFileSync(
  outputFile,
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`
);
console.log(`Generated sitemap with ${orderedRoutes.length} URLs at ${outputFile}`);
