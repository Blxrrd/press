import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const swPath = resolve(root, 'dist', 'sw.js');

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

const next = src.replace('press-app-__BUILD_ID__', `press-app-${buildId}`);
writeFileSync(swPath, next, 'utf8');
console.log(`[stamp-sw] Stamped dist/sw.js with press-app-${buildId}`);
