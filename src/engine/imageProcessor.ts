import UPNG from 'upng-js';
import type { GlobalSettings, QueueItem } from '../types/media';
import { buildOutputFilename, computeResizedDimensions, resolveTargetExt } from './metadata';

function extToMime(ext: string): string {
  switch (ext) {
    case 'webp':
      return 'image/webp';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'avif':
      return 'image/avif';
    default:
      return 'image/webp';
  }
}

async function decodeToImageBitmap(file: File, ext: string): Promise<HTMLImageElement | ImageBitmap> {
  let sourceBlob: Blob = file;

  if (ext === 'heic' || ext === 'heif') {
    const heic2any = (await import('heic2any')).default;
    const converted = await heic2any({
      blob: file,
      toType: 'image/png',
      quality: 0.95,
    });
    sourceBlob = Array.isArray(converted) ? converted[0] : converted;
  }

  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(sourceBlob);
    } catch {
      // fallback to HTMLImageElement
    }
  }

  const url = URL.createObjectURL(sourceBlob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode image in browser'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function getSourceDimensions(source: HTMLImageElement | ImageBitmap): { width: number; height: number } {
  if (source instanceof HTMLImageElement) {
    return { width: source.naturalWidth, height: source.naturalHeight };
  }
  return { width: source.width, height: source.height };
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Browser failed to encode ${mime}`));
      },
      mime,
      quality
    );
  });
}

function encodePngQuantized(canvas: HTMLCanvasElement, cnum: number): Blob {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const rgba = imageData.data.buffer.slice(
    imageData.data.byteOffset,
    imageData.data.byteOffset + imageData.data.byteLength
  ) as ArrayBuffer;

  const mod = UPNG as unknown as {
    encode?: typeof UPNG.encode;
    default?: { encode?: typeof UPNG.encode };
  };
  const encodeFn = mod.encode ?? mod.default?.encode;
  if (typeof encodeFn !== 'function') {
    throw new Error('PNG encoder unavailable');
  }

  const encoded = encodeFn([rgba], canvas.width, canvas.height, cnum);
  return new Blob([encoded], { type: 'image/png' });
}

async function encodeCanvasWithFallback(
  canvas: HTMLCanvasElement,
  desiredExt: string,
  quality: number
): Promise<{ blob: Blob; ext: string }> {
  const desiredMime = extToMime(desiredExt);
  const blob = await canvasToBlob(canvas, desiredMime, desiredExt === 'png' ? undefined : quality);

  // Some browsers silently fall back to PNG when asked for image/avif
  if (desiredExt === 'avif' && blob.type !== 'image/avif') {
    const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
    return { blob: webpBlob, ext: webpBlob.type === 'image/webp' ? 'webp' : 'jpg' };
  }

  return { blob, ext: desiredExt };
}

function renderToCanvas(
  source: HTMLImageElement | ImageBitmap,
  width: number,
  height: number,
  fillWhiteBackground: boolean
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }
  if (fillWhiteBackground) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

export async function processImage(
  item: QueueItem,
  settings: GlobalSettings,
  onProgress: (progress: number, note?: string) => void
): Promise<{ blob: Blob; outputName: string; outputExt: string; alreadyOptimal?: boolean }> {
  onProgress(15, item.ext === 'heic' || item.ext === 'heif' ? 'Decoding HEIC…' : 'Decoding image…');
  const source = await decodeToImageBitmap(item.file, item.ext);
  const { width: srcW, height: srcH } = getSourceDimensions(source);

  const target = resolveTargetExt(item.kind, item.ext, item.format);
  let targetExt = target.ext;
  const { width, height } = computeResizedDimensions(srcW, srcH, item.resize);

  onProgress(40, targetExt === 'png' ? 'Optimizing PNG palette…' : 'Encoding…');

  const fillWhite = targetExt === 'jpg';
  let canvas = renderToCanvas(source, width, height, fillWhite);

  let finalBlob: Blob;

  if (targetExt === 'png') {
    if (settings.mode === 'balanced') {
      finalBlob = encodePngQuantized(canvas, 256);
    } else if (settings.mode === 'max') {
      finalBlob = encodePngQuantized(canvas, 96);
    } else {
      // Target MB mode: step down palette size, then downscale if still over target
      const targetBytes = Math.max(0.05, settings.targetMB) * 1024 * 1024;
      const paletteSteps = [256, 128, 64, 32];
      let best: Blob | null = null;
      let last = encodePngQuantized(canvas, 256);

      for (const cnum of paletteSteps) {
        onProgress(55, `Quantizing PNG (${cnum} colors)…`);
        const candidate = cnum === 256 ? last : encodePngQuantized(canvas, cnum);
        last = candidate;
        if (candidate.size <= targetBytes) {
          best = candidate;
          break;
        }
      }

      if (best) {
        finalBlob = best;
      } else {
        let scale = 0.85;
        let current = last;
        while (current.size > targetBytes && scale >= 0.25) {
          onProgress(78, 'Resizing to hit target…');
          const nextW = Math.max(1, Math.round(width * scale));
          const nextH = Math.max(1, Math.round(height * scale));
          canvas = renderToCanvas(source, nextW, nextH, false);
          current = encodePngQuantized(canvas, 128);
          scale -= 0.15;
        }
        finalBlob = current;
      }
    }
  } else if (settings.mode === 'balanced') {
    const encoded = await encodeCanvasWithFallback(canvas, targetExt, 0.82);
    finalBlob = encoded.blob;
    targetExt = encoded.ext;
  } else if (settings.mode === 'max') {
    const encoded = await encodeCanvasWithFallback(canvas, targetExt, 0.55);
    finalBlob = encoded.blob;
    targetExt = encoded.ext;
  } else {
    // Target MB mode: binary search quality first, then downscale progressively if needed
    const targetBytes = Math.max(0.05, settings.targetMB) * 1024 * 1024;
    let low = 0.1;
    let high = 0.95;
    let best: Blob | null = null;
    let bestExt = targetExt;

    for (let i = 0; i < 6; i++) {
      const mid = (low + high) / 2;
      onProgress(45 + i * 7, 'Tuning quality…');
      const attempt = await encodeCanvasWithFallback(canvas, targetExt, mid);
      bestExt = attempt.ext;
      if (attempt.blob.size <= targetBytes) {
        best = attempt.blob;
        low = mid;
      } else {
        high = mid;
      }
    }

    if (best) {
      finalBlob = best;
      targetExt = bestExt;
    } else {
      let scale = 0.8;
      let current = (await encodeCanvasWithFallback(canvas, targetExt, 0.45)).blob;
      while (current.size > targetBytes && scale >= 0.25) {
        onProgress(82, 'Downscaling to fit target…');
        const nextW = Math.max(1, Math.round(width * scale));
        const nextH = Math.max(1, Math.round(height * scale));
        canvas = renderToCanvas(source, nextW, nextH, fillWhite);
        const attempt = await encodeCanvasWithFallback(canvas, targetExt, 0.6);
        current = attempt.blob;
        targetExt = attempt.ext;
        scale -= 0.15;
      }
      finalBlob = current;
    }
  }

  if (source instanceof ImageBitmap) {
    source.close();
  }

  // Never-inflate guard: keep original when keeping same format & dimensions and output grew
  const normalizedInputExt = item.ext === 'jpeg' ? 'jpg' : item.ext;
  if (
    targetExt === normalizedInputExt &&
    item.resize === 'original' &&
    finalBlob.size >= item.file.size
  ) {
    onProgress(100);
    return {
      blob: item.file,
      outputName: item.name,
      outputExt: normalizedInputExt,
      alreadyOptimal: true,
    };
  }

  onProgress(100);
  return {
    blob: finalBlob,
    outputName: buildOutputFilename(item.name, targetExt),
    outputExt: targetExt,
  };
}
