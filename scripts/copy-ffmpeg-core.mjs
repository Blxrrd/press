import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = resolve(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm');
const destDir = resolve(root, 'public', 'ffmpeg');

if (!existsSync(srcDir)) {
  console.warn('[copy-ffmpeg] @ffmpeg/core dist/esm not found yet, skipping.');
  process.exit(0);
}

mkdirSync(destDir, { recursive: true });

// Remove legacy unsplit wasm file so Cloudflare Pages' 25 MiB limit is always satisfied
const legacyWasm = resolve(destDir, 'ffmpeg-core.wasm');
if (existsSync(legacyWasm)) {
  rmSync(legacyWasm);
  console.log('[copy-ffmpeg] Removed legacy unsplit ffmpeg-core.wasm');
}

const jsSrc = resolve(srcDir, 'ffmpeg-core.js');
const jsDest = resolve(destDir, 'ffmpeg-core.js');
if (existsSync(jsSrc)) {
  cpSync(jsSrc, jsDest);
  console.log('[copy-ffmpeg] Copied ffmpeg-core.js -> public/ffmpeg/ffmpeg-core.js');
} else {
  console.warn(`[copy-ffmpeg] Missing expected file: ${jsSrc}`);
}

const wasmSrc = resolve(srcDir, 'ffmpeg-core.wasm');
if (existsSync(wasmSrc)) {
  const buf = readFileSync(wasmSrc);
  const mid = Math.ceil(buf.length / 2);
  const part0 = buf.subarray(0, mid);
  const part1 = buf.subarray(mid);

  const part0Dest = resolve(destDir, 'ffmpeg-core.wasm.part0');
  const part1Dest = resolve(destDir, 'ffmpeg-core.wasm.part1');
  writeFileSync(part0Dest, part0);
  writeFileSync(part1Dest, part1);

  console.log(
    `[copy-ffmpeg] Split ffmpeg-core.wasm (${(buf.length / 1024 / 1024).toFixed(2)} MB) -> part0 (${(part0.length / 1024 / 1024).toFixed(2)} MB) + part1 (${(part1.length / 1024 / 1024).toFixed(2)} MB)`
  );
} else {
  console.warn(`[copy-ffmpeg] Missing expected file: ${wasmSrc}`);
}
