import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');
const swPath = resolve(distDir, 'sw.js');

if (!existsSync(swPath)) {
  console.warn('[stamp-sw] dist/sw.js not found, skipping.');
  process.exit(0);
}

const buildId = Date.now().toString(36);
const src = readFileSync(swPath, 'utf8');
if (!src.includes('press-app-__BUILD_ID__')) {
  console.warn('[stamp-sw] Placeholder press-app-__BUILD_ID__ not found in dist/sw.js.');
  process.exit(0);
}

const precacheUrls = ['/'];
for (const rootAsset of [
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
]) {
  if (existsSync(resolve(distDir, rootAsset))) {
    precacheUrls.push(`/${rootAsset}`);
  }
}

const warmUrls = [];
const assetsDir = resolve(distDir, 'assets');
if (existsSync(assetsDir)) {
  for (const file of readdirSync(assetsDir).sort()) {
    if (file.startsWith('heic2any-') && file.endsWith('.js')) {
      warmUrls.push(`/assets/${file}`);
    } else if (
      file.endsWith('.css') ||
      file.endsWith('.js') ||
      (file.endsWith('.woff2') && file.includes('inter-latin-'))
    ) {
      precacheUrls.push(`/assets/${file}`);
    }
  }
}

let next = src.replace('press-app-__BUILD_ID__', `press-app-${buildId}`);
next = next.replace(
  /const PRECACHE_URLS = \[[\s\S]*?\];/,
  `const PRECACHE_URLS = ${JSON.stringify(precacheUrls)};`
);
next = next.replace(
  'const WARM_URLS = [];',
  `const WARM_URLS = ${JSON.stringify(warmUrls)};`
);

writeFileSync(swPath, next, 'utf8');
console.log(
  `[stamp-sw] Stamped dist/sw.js with press-app-${buildId} (${precacheUrls.length} precached, ${warmUrls.length} warmed)`
);
