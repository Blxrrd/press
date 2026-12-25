import {
  AUDIO_FORMATS,
  GlobalSettings,
  IMAGE_FORMATS,
  MediaKind,
  OutputFormat,
  QueueItem,
  ResizeOption,
  VIDEO_FORMATS,
  type FileMetadata,
} from '../types/media';

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'avif', 'bmp', 'gif', 'heic', 'heif']);
const VIDEO_EXTS = new Set(['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus']);

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx === -1) return '';
  return filename.slice(idx + 1).toLowerCase();
}

export function getBaseName(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx === -1) return filename;
  return filename.slice(0, idx);
}

export function detectMediaKind(file: File): MediaKind | null {
  const ext = getExtension(file.name);
  if (IMAGE_EXTS.has(ext) || file.type.startsWith('image/')) return 'image';
  if (VIDEO_EXTS.has(ext) || file.type.startsWith('video/')) return 'video';
  if (AUDIO_EXTS.has(ext) || file.type.startsWith('audio/')) return 'audio';
  return null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds)) return '';
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function formatSavingsPercent(originalSize: number, nextSize: number): {
  label: string;
  isSmaller: boolean;
} {
  if (originalSize <= 0) return { label: '0%', isSmaller: true };
  const pct = Math.round(((originalSize - nextSize) / originalSize) * 100);
  if (pct > 0) return { label: `-${pct}%`, isSmaller: true };
  if (pct < 0) return { label: `+${Math.abs(pct)}%`, isSmaller: false };
  return { label: '0%', isSmaller: true };
}

export function resolveTargetExt(
  kind: MediaKind,
  inputExt: string,
  globalFormat: OutputFormat
): { ext: string; note?: string; viaAudioExtract?: boolean } {
  const normalizedInput = inputExt === 'jpeg' ? 'jpg' : inputExt;

  if (globalFormat === 'original') {
    if (kind === 'image') {
      if (normalizedInput === 'heic' || normalizedInput === 'heif' || normalizedInput === 'bmp') {
        return { ext: 'jpg', note: `${normalizedInput.toUpperCase()} → JPG` };
      }
      if (normalizedInput === 'gif') {
        return { ext: 'webp', note: 'Static WebP' };
      }
      return { ext: IMAGE_FORMATS.has(normalizedInput as OutputFormat) ? normalizedInput : 'webp' };
    }
    if (kind === 'video') {
      if (normalizedInput === 'mov' || normalizedInput === 'mkv' || normalizedInput === 'avi' || normalizedInput === 'm4v') {
        return { ext: 'mp4', note: `${normalizedInput.toUpperCase()} → MP4` };
      }
      return { ext: normalizedInput === 'webm' ? 'webm' : 'mp4' };
    }
    // audio
    if (normalizedInput === 'flac' || normalizedInput === 'opus' || normalizedInput === 'aac') {
      return { ext: 'mp3', note: `${normalizedInput.toUpperCase()} → MP3` };
    }
    return { ext: AUDIO_FORMATS.has(normalizedInput as OutputFormat) ? normalizedInput : 'mp3' };
  }

  // Video -> Audio extraction is allowed!
  if (kind === 'video' && AUDIO_FORMATS.has(globalFormat)) {
    return { ext: globalFormat, note: 'Audio extracted', viaAudioExtract: true };
  }

  if (kind === 'image' && IMAGE_FORMATS.has(globalFormat)) {
    return { ext: globalFormat };
  }
  if (kind === 'video' && VIDEO_FORMATS.has(globalFormat)) {
    return { ext: globalFormat };
  }
  if (kind === 'audio' && AUDIO_FORMATS.has(globalFormat)) {
    return { ext: globalFormat };
  }

  // Incompatible global format for this file kind -> gracefully keep original equivalent
  return resolveTargetExt(kind, inputExt, 'original');
}

export function buildOutputFilename(inputName: string, targetExt: string): string {
  return `${getBaseName(inputName)}_press.${targetExt}`;
}

export function computeResizedDimensions(
  width: number,
  height: number,
  resize: ResizeOption,
  evenOnly = false
): { width: number; height: number } {
  let w = width;
  let h = height;

  if (resize === '50%') {
    w = width * 0.5;
    h = height * 0.5;
  } else if (resize === '1080p' || resize === '720p') {
    const maxEdge = resize === '1080p' ? 1920 : 1280;
    const maxShort = resize === '1080p' ? 1080 : 720;
    const isLandscape = width >= height;
    const scaleW = isLandscape ? maxEdge / width : maxShort / width;
    const scaleH = isLandscape ? maxShort / height : maxEdge / height;
    const scale = Math.min(1, scaleW, scaleH);
    w = width * scale;
    h = height * scale;
  }

  let rw = Math.max(1, Math.round(w));
  let rh = Math.max(1, Math.round(h));

  if (evenOnly) {
    rw = Math.max(2, Math.floor(rw / 2) * 2);
    rh = Math.max(2, Math.floor(rh / 2) * 2);
  }

  return { width: rw, height: rh };
}

export function estimateOutputSize(item: QueueItem, settings: GlobalSettings): number {
  const { ext, viaAudioExtract } = resolveTargetExt(item.kind, item.ext, item.format);
  const original = item.size;
  const normalizedInput = item.ext === 'jpeg' ? 'jpg' : item.ext.toLowerCase();
  const keepingSameFormat = ext === normalizedInput;
  const keepingOriginalDims = item.kind === 'audio' || viaAudioExtract || item.resize === 'original';

  if (settings.mode === 'target') {
    const targetBytes = Math.max(0.1, settings.targetMB) * 1024 * 1024;
    return Math.min(original, Math.round(targetBytes * 0.94));
  }

  // Video (excluding GIF & audio extraction)
  if (item.kind === 'video' && !viaAudioExtract && ext !== 'gif') {
    const { width, height, duration } = item.metadata;
    if (width && height && duration) {
      const dims = computeResizedDimensions(width, height, item.resize, true);
      const areaFactor = Math.pow((dims.width * dims.height) / (1920 * 1080), 0.78);
      const codecScale = ext === 'webm' ? 0.85 : 1;
      const expectedVideoKbps = Math.max(
        settings.mode === 'max' ? 140 : 220,
        areaFactor * (settings.mode === 'max' ? 1850 : 4200) * codecScale
      );
      const audioKbps = settings.mode === 'max' ? 96 : 128;
      const estBytes = Math.round((((expectedVideoKbps + audioKbps) * 1000) / 8) * duration);
      return Math.max(1024, keepingSameFormat && keepingOriginalDims ? Math.min(original, estBytes) : estBytes);
    }

    let ratio = settings.mode === 'balanced' ? 0.55 : 0.30;
    if (item.resize === '50%') ratio *= 0.45;
    else if (item.resize === '720p') ratio *= 0.68;
    else if (item.resize === '1080p') ratio *= 0.85;
    return Math.max(1024, Math.round(original * ratio));
  }

  // Audio (including video -> audio extraction)
  if (item.kind === 'audio' || viaAudioExtract) {
    const { duration } = item.metadata;
    if (ext === 'wav') {
      if (duration) {
        return Math.max(1024, Math.round(duration * 176400));
      }
      return Math.max(1024, original);
    }
    if (duration) {
      let targetKbps = settings.mode === 'balanced' ? 160 : 96;
      if (item.kind === 'audio' && keepingSameFormat) {
        const inputKbps = (original * 8) / duration / 1000;
        targetKbps = Math.min(targetKbps, Math.max(48, Math.floor(inputKbps * 0.85)));
      }
      const estBytes = Math.round(((targetKbps * 1000) / 8) * duration);
      return Math.max(1024, item.kind === 'audio' && keepingSameFormat ? Math.min(original, estBytes) : estBytes);
    }

    let ratio: number;
    if (viaAudioExtract) ratio = 0.08;
    else if (item.ext === 'wav' || item.ext === 'flac') ratio = settings.mode === 'balanced' ? 0.18 : 0.11;
    else ratio = settings.mode === 'balanced' ? 0.72 : 0.45;
    return Math.max(1024, Math.round(original * ratio));
  }

  // Image
  if (item.kind === 'image') {
    const { width, height } = item.metadata;
    if (width && height) {
      const dims = computeResizedDimensions(width, height, item.resize, false);
      const pixels = dims.width * dims.height;
      const bpp =
        ext === 'webp' || ext === 'avif'
          ? settings.mode === 'balanced'
            ? 0.65
            : 0.32
          : ext === 'png'
          ? settings.mode === 'balanced'
            ? 1.9
            : 1.1
          : settings.mode === 'balanced'
          ? 0.95
          : 0.48;
      const estBytes = Math.round((pixels * bpp) / 8);
      return Math.max(1024, keepingSameFormat && keepingOriginalDims ? Math.min(original, estBytes) : estBytes);
    }

    let ratio: number;
    if (ext === 'png') ratio = settings.mode === 'balanced' ? 0.38 : 0.24;
    else if (ext === 'webp' || ext === 'avif') ratio = settings.mode === 'balanced' ? 0.34 : 0.18;
    else if (item.ext === 'heic' || item.ext === 'heif') ratio = settings.mode === 'balanced' ? 0.58 : 0.32;
    else ratio = settings.mode === 'balanced' ? 0.48 : 0.26;
    if (item.resize === '50%') ratio *= 0.45;
    else if (item.resize === '720p') ratio *= 0.68;
    else if (item.resize === '1080p') ratio *= 0.85;
    return Math.max(1024, Math.round(original * ratio));
  }

  // Video -> GIF fallback
  let ratio = 0.65;
  if (item.resize === '50%') ratio *= 0.45;
  else if (item.resize === '720p') ratio *= 0.68;
  else if (item.resize === '1080p') ratio *= 0.85;
  return Math.max(1024, Math.round(original * ratio));
}

export function buildFileSpecs(item: QueueItem, settings: GlobalSettings): string {
  const parts: string[] = [];
  const { width, height, duration } = item.metadata;

  if (width && height) {
    parts.push(`${width}×${height}`);
  }
  if (duration) {
    parts.push(formatDuration(duration));
  }
  if (item.kind === 'image' && settings.stripExif) {
    parts.push('EXIF stripped');
  }

  const target = resolveTargetExt(item.kind, item.ext, item.format);
  if (target.note) {
    parts.push(target.note);
  }

  return parts.join(' · ');
}

export async function probeMediaMetadata(file: File, kind: MediaKind): Promise<FileMetadata> {
  const ext = getExtension(file.name);
  const url = URL.createObjectURL(file);

  if (kind === 'image') {
    // HEIC usually cannot be decoded natively by Chromium <img>
    if (ext === 'heic' || ext === 'heif') {
      URL.revokeObjectURL(url);
      return {};
    }
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        const timer = window.setTimeout(() => reject(new Error('Image probe timeout')), 4000);
        el.onload = () => {
          window.clearTimeout(timer);
          resolve(el);
        };
        el.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('Image decode failed'));
        };
        el.src = url;
      });
      return {
        width: img.naturalWidth,
        height: img.naturalHeight,
        thumbnailUrl: url,
      };
    } catch {
      URL.revokeObjectURL(url);
      return {};
    }
  }

  if (kind === 'video') {
    try {
      const meta = await new Promise<FileMetadata>((resolve) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.muted = true;
        video.playsInline = true;

        let settled = false;
        const finish = (result: FileMetadata) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          video.pause();
          video.removeAttribute('src');
          video.load();
          URL.revokeObjectURL(url);
          resolve(result);
        };

        const timer = window.setTimeout(() => finish({}), 4000);

        video.onloadedmetadata = () => {
          const width = video.videoWidth || undefined;
          const height = video.videoHeight || undefined;
          const duration = Number.isFinite(video.duration) ? video.duration : undefined;
          const seekTarget = duration ? Math.min(0.5, duration * 0.1) : 0;

          if (seekTarget > 0) {
            video.currentTime = seekTarget;
          } else {
            finish({ width, height, duration });
          }

          video.onseeked = () => {
            try {
              const canvas = document.createElement('canvas');
              const tw = 80;
              const th = width && height ? Math.max(40, Math.round((height / width) * tw)) : 80;
              canvas.width = tw;
              canvas.height = th;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(video, 0, 0, tw, th);
                canvas.toBlob(
                  (blob) => {
                    if (blob) {
                      finish({ width, height, duration, thumbnailUrl: URL.createObjectURL(blob) });
                    } else {
                      finish({ width, height, duration });
                    }
                  },
                  'image/jpeg',
                  0.7
                );
                return;
              }
            } catch {
              // ignore thumbnail error
            }
            finish({ width, height, duration });
          };
        };

        video.onerror = () => finish({});
        video.src = url;
      });
      return meta;
    } catch {
      URL.revokeObjectURL(url);
      return {};
    }
  }

  // Audio metadata
  try {
    const duration = await new Promise<number | undefined>((resolve) => {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      const timer = window.setTimeout(() => {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        URL.revokeObjectURL(url);
        resolve(undefined);
      }, 3000);

      audio.onloadedmetadata = () => {
        window.clearTimeout(timer);
        const dur = Number.isFinite(audio.duration) ? audio.duration : undefined;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        URL.revokeObjectURL(url);
        resolve(dur);
      };
      audio.onerror = () => {
        window.clearTimeout(timer);
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        URL.revokeObjectURL(url);
        resolve(undefined);
      };
      audio.src = url;
    });
    return { duration };
  } catch {
    URL.revokeObjectURL(url);
    return {};
  }
}
