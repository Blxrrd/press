# Press

Fast, 100% local media converter and compressor that runs entirely in your browser. Zero uploads, zero ads, zero accounts, and works offline once loaded.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![100% Local](https://img.shields.io/badge/privacy-100%25%20local-15803D)
![Offline PWA](https://img.shields.io/badge/PWA-offline%20ready-111418)

<!-- Replace with your live Cloudflare Pages URL once deployed -->
<!-- **Live:** https://press-media.pages.dev -->

![Press Queue](docs/preview-queue.png)

## Why Press?

Most online converters make you wait for uploads, slap watermarks or 100 MB caps on files, and bury the download button under ads. Press skips the server entirely—every image, video, and audio file is processed locally on your device using Canvas, `heic2any`, and WebAssembly FFmpeg.

## Features

- **Per-file controls** — Pick output format and resize dimensions per file (only showing options valid for that media type), or convert & compress a mixed batch in one go.
- **Custom Target MB cap** — Choose `Balanced` (visually lossless), `Max` (smallest size), or `Target MB` with any custom limit (including decimals) calculated via quality binary search / bitrate math.
- **Real PNG compression** — TinyPNG-style palette quantization via `upng-js`, plus a never-inflate guard that keeps the original file (`Already optimal`) when re-encoding would grow it.
- **Privacy by default** — Files never leave your browser. Optional EXIF/metadata stripping included.
- **Zero external requests** — Fonts (`@fontsource/inter`) and WebAssembly binaries are bundled locally.
- **Offline PWA** — Installable in your browser with automatic cache versioning across updates.
- **Batch export & paste** — Drop multiple files, drag anywhere onto the window, paste images with `Ctrl+V`, and export everything as a single ZIP.
- **Light & dark themes** — Defaults to dark mode; toggle via the reactive mascot in the header (with smooth radial view transitions and cursor-tracking eyes).

## Supported Formats

| Type | Input Formats | Output Formats |
| --- | --- | --- |
| **Image** | JPG, JPEG, PNG, WebP, AVIF, BMP, GIF, HEIC, HEIF | WebP, JPG, PNG, AVIF |
| **Video** | MP4, MOV, WebM, MKV, AVI, M4V | MP4, WebM, GIF *(or extract audio to MP3, OGG, M4A, WAV)* |
| **Audio** | MP3, WAV, FLAC, OGG, M4A, AAC, Opus | MP3, OGG, M4A, WAV |

## Preview

![Press Dropzone](docs/preview-dropzone.png)

## Architecture & Privacy

- **Images** are decoded locally (using `heic2any` for HEIC/HEIF), resized on Canvas with high-quality smoothing, stripped of EXIF metadata, and re-encoded directly in the browser (`upng-js` palette quantization for PNG, with a never-inflate guard).
- **Video & audio** run through `@ffmpeg/ffmpeg` (WebAssembly) loaded from local `/ffmpeg/` assets. Because Cloudflare Pages enforces a 25 MiB per-file limit, `scripts/copy-ffmpeg-core.mjs` automatically splits the 30.7 MB `ffmpeg-core.wasm` into two ~15.4 MB chunks (`part0` and `part1`), which are fetched in parallel and stitched back into a Blob URL in memory.
- **Cross-origin isolation** (`COOP: same-origin`, `COEP: credentialless`) is configured in both `vite.config.ts` and `public/_headers`.
- **Service Worker caching** keeps the app shell in a build-stamped cache (`press-app-<buildId>`) while caching FFmpeg separately (`press-ffmpeg-v1`), so UI updates roll out cleanly without forcing users to re-download the 30 MB WASM engine.

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

`npm install` and `npm run build` automatically run `scripts/copy-ffmpeg-core.mjs` to prepare and split the FFmpeg WASM files into `public/ffmpeg/`.

## Deploy to Cloudflare Pages

1. Push this repository to GitHub.
2. Open the Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Select the repository with:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Deploy. Every subsequent `git push` automatically rebuilds and updates the live site.

## License

[MIT](LICENSE)
