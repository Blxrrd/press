import UPNG from 'upng-js';
import type { GlobalSettings, QueueItem } from '../types/media';
import { preserveImageMetadata, stripImageMetadataLossless } from './exif';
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

  if (typeof createImageBitmap === 'function' && ext !== 'svg') {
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
    return {
      width: source.naturalWidth || source.width || 512,
      height: source.naturalHeight || source.height || 512,
    };
  }
  return {
    width: source.width || 512,
    height: source.height || 512,
  };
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

function renderToCanvas(
  source: HTMLImageElement | ImageBitmap,
  width: number,
  height: number,
  fillWhiteBackground: boolean
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }
  if (fillWhiteBackground) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function ensureWhiteBackedCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0);
  return out;
}

async function encodeCanvasWithFallback(
  canvas: HTMLCanvasElement,
  desiredExt: string,
  quality: number
): Promise<{ blob: Blob; ext: string }> {
  const desiredMime = extToMime(desiredExt);
  const blob = await canvasToBlob(canvas, desiredMime, desiredExt === 'png' ? undefined : quality);

  // Some browsers silently fall back to PNG when asked for image/avif or image/webp
  if (desiredExt === 'avif' && blob.type !== 'image/avif') {
    const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
    if (webpBlob.type === 'image/webp') {
      return { blob: webpBlob, ext: 'webp' };
    }
    const jpegBlob = await canvasToBlob(ensureWhiteBackedCanvas(canvas), 'image/jpeg', quality);
    return { blob: jpegBlob, ext: 'jpg' };
  }

  if (desiredExt === 'webp' && blob.type !== 'image/webp') {
    const jpegBlob = await canvasToBlob(ensureWhiteBackedCanvas(canvas), 'image/jpeg', quality);
    return { blob: jpegBlob, ext: 'jpg' };
  }

  return { blob, ext: desiredExt };
}

export async function processImage(
  item: QueueItem,
  settings: GlobalSettings,
  onProgress: (progress: number, note?: string) => void
): Promise<{ blob: Blob; outputName: string; outputExt: string; alreadyOptimal?: boolean }> {
  onProgress(15, item.ext === 'heic' || item.ext === 'heif' ? 'Decoding HEIC…' : 'Decoding image…');
  const source = await decodeToImageBitmap(item.file, item.ext);

  try {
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
            if (current.size > targetBytes) {
              current = encodePngQuantized(canvas, 64);
            }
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
      let lowestAttempt: Blob | null = null;
      let bestExt = targetExt;

      for (let i = 0; i < 6; i++) {
        const mid = (low + high) / 2;
        onProgress(45 + i * 7, 'Tuning quality…');
        const attempt = await encodeCanvasWithFallback(canvas, bestExt, mid);
        bestExt = attempt.ext;
        if (!lowestAttempt || attempt.blob.size < lowestAttempt.size) {
          lowestAttempt = attempt.blob;
        }
        if (attempt.blob.size <= targetBytes) {
          best = attempt.blob;
          low = mid;
        } else {
          high = mid;
        }
      }

      targetExt = bestExt;

      if (best) {
        finalBlob = best;
      } else {
        let scale = 0.8;
        let current = lowestAttempt ?? (await encodeCanvasWithFallback(canvas, targetExt, 0.45)).blob;
        const downscaleFillWhite = targetExt === 'jpg';
        while (current.size > targetBytes && scale >= 0.25) {
          onProgress(82, 'Downscaling to fit target…');
          const nextW = Math.max(1, Math.round(width * scale));
          const nextH = Math.max(1, Math.round(height * scale));
          canvas = renderToCanvas(source, nextW, nextH, downscaleFillWhite);
          const attempt = await encodeCanvasWithFallback(canvas, targetExt, 0.5);
          current = attempt.blob;
          targetExt = attempt.ext;
          if (current.size > targetBytes && scale < 0.4) {
            const tighter = await encodeCanvasWithFallback(canvas, targetExt, 0.28);
            current = tighter.blob;
            targetExt = tighter.ext;
          }
          scale -= 0.15;
        }
        finalBlob = current;
      }
    }

    if (!settings.stripExif) {
      finalBlob = await preserveImageMetadata(item.file, item.ext, finalBlob, targetExt);
    }

    // Never-inflate guard: keep original when keeping same format & dimensions and output grew
    const normalizedInputExt = item.ext === 'jpeg' ? 'jpg' : item.ext.toLowerCase();
    if (
      targetExt === normalizedInputExt &&
      item.resize === 'original' &&
      finalBlob.size >= item.file.size
    ) {
      if (!settings.stripExif) {
        onProgress(100);
        return {
          blob: item.file,
          outputName: item.name,
          outputExt: normalizedInputExt,
          alreadyOptimal: true,
        };
      }

      // Strip EXIF is enabled: never return raw original bytes if they still contain metadata
      const lossless = await stripImageMetadataLossless(item.file, normalizedInputExt);
      if (lossless && !lossless.stripped) {
        onProgress(100);
        return {
          blob: item.file,
          outputName: item.name,
          outputExt: normalizedInputExt,
          alreadyOptimal: true,
        };
      }
      if (lossless && lossless.stripped) {
        onProgress(100);
        return {
          blob: lossless.blob,
          outputName: buildOutputFilename(item.name, normalizedInputExt),
          outputExt: normalizedInputExt,
        };
      }

      // Orientation != 1 or unsupported lossless strip: try lower quality to avoid inflating while stripping EXIF
      if (targetExt === 'jpg' || targetExt === 'webp') {
        for (const q of [0.7, 0.58, 0.45]) {
          const retry = await encodeCanvasWithFallback(canvas, targetExt, q);
          if (retry.ext === targetExt && retry.blob.size < finalBlob.size) {
            finalBlob = retry.blob;
          }
          if (finalBlob.size <= item.file.size) break;
        }
      }
    }

    onProgress(100);
    return {
      blob: finalBlob,
      outputName: buildOutputFilename(item.name, targetExt),
      outputExt: targetExt,
    };
  } finally {
    if (source instanceof ImageBitmap) {
      source.close();
    }
  }
}
