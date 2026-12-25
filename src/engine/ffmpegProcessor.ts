import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import type { GlobalSettings, QueueItem } from '../types/media';
import { buildOutputFilename, resolveTargetExt } from './metadata';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoading: Promise<FFmpeg> | null = null;
let currentProgressHandler: ((ratio: number) => void) | null = null;
let activeBlobUrls: string[] = [];

export function releaseFFmpeg(): void {
  currentProgressHandler = null;
  if (ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch {
      // ignore termination errors
    }
    ffmpegInstance = null;
  }
  ffmpegLoading = null;
  for (const url of activeBlobUrls) {
    URL.revokeObjectURL(url);
  }
  activeBlobUrls = [];
}

async function loadSplitWasmURL(): Promise<string> {
  const [res0, res1] = await Promise.all([
    fetch('/ffmpeg/ffmpeg-core.wasm.part0'),
    fetch('/ffmpeg/ffmpeg-core.wasm.part1'),
  ]);
  if (!res0.ok || !res1.ok) {
    throw new Error(
      `Failed to load FFmpeg WASM parts (${res0.status}, ${res1.status})`
    );
  }
  const [buf0, buf1] = await Promise.all([res0.arrayBuffer(), res1.arrayBuffer()]);
  const merged = new Uint8Array(buf0.byteLength + buf1.byteLength);
  merged.set(new Uint8Array(buf0), 0);
  merged.set(new Uint8Array(buf1), buf0.byteLength);
  const blob = new Blob([merged], { type: 'application/wasm' });
  return URL.createObjectURL(blob);
}

async function getFFmpeg(onStatus: (status: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }
  if (ffmpegLoading) {
    onStatus('Loading FFmpeg engine…');
    return ffmpegLoading;
  }

  ffmpegLoading = (async () => {
    onStatus('Loading FFmpeg engine (~30 MB, cached locally)…');
    const ff = new FFmpeg();
    ff.on('progress', ({ progress }) => {
      if (currentProgressHandler) {
        const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
        currentProgressHandler(clamped);
      }
    });

    const coreURL = await toBlobURL('/ffmpeg/ffmpeg-core.js', 'text/javascript');
    activeBlobUrls.push(coreURL);
    const wasmURL = await loadSplitWasmURL();
    activeBlobUrls.push(wasmURL);

    await ff.load({ coreURL, wasmURL });
    ffmpegInstance = ff;
    return ff;
  })();

  try {
    return await ffmpegLoading;
  } catch (err) {
    ffmpegLoading = null;
    for (const url of activeBlobUrls) {
      URL.revokeObjectURL(url);
    }
    activeBlobUrls = [];
    throw err;
  }
}

function getScaleFilter(resize: QueueItem['resize']): string | null {
  switch (resize) {
    case '1080p':
      return "scale='min(1920,trunc(iw/2)*2)':'min(1080,trunc(ih/2)*2)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2";
    case '720p':
      return "scale='min(1280,trunc(iw/2)*2)':'min(720,trunc(ih/2)*2)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2";
    case '50%':
      return 'scale=trunc(iw/4)*2:trunc(ih/4)*2';
    default:
      return 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
  }
}

function extToOutputMime(ext: string): string {
  switch (ext) {
    case 'mp4':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'gif':
      return 'image/gif';
    case 'mp3':
      return 'audio/mpeg';
    case 'ogg':
      return 'audio/ogg';
    case 'm4a':
      return 'audio/mp4';
    case 'wav':
      return 'audio/wav';
    default:
      return 'application/octet-stream';
  }
}

export async function processMediaWithFFmpeg(
  item: QueueItem,
  settings: GlobalSettings,
  onProgress: (progress: number, note?: string) => void,
  onLoadingChange: (loading: boolean, note?: string) => void
): Promise<{ blob: Blob; outputName: string; outputExt: string; alreadyOptimal?: boolean }> {
  onLoadingChange(true, 'Initializing FFmpeg…');
  const ff = await getFFmpeg((msg) => onLoadingChange(true, msg));
  onLoadingChange(false);

  const target = resolveTargetExt(item.kind, item.ext, item.format);
  const outputExt = target.ext;
  const safeId = item.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'job';
  const inputName = `in_${safeId}.${item.ext || 'bin'}`;
  const outName = `out_${safeId}.${outputExt}`;

  const args: string[] = ['-i', inputName];

  if (settings.stripExif) {
    args.push('-map_metadata', '-1');
  }

  const isAudioOutput =
    item.kind === 'audio' || outputExt === 'mp3' || outputExt === 'ogg' || outputExt === 'm4a' || outputExt === 'wav';
  const normalizedInputExt = item.ext.toLowerCase();
  const keepingSameFormat = outputExt === normalizedInputExt;
  const keepingOriginalDimensions = isAudioOutput || item.resize === 'original';

  if (isAudioOutput) {
    args.push('-vn');
    const duration = item.metadata.duration || 0;

    let audioBitrateKbps = settings.mode === 'balanced' ? 160 : 96;
    if (settings.mode === 'target' && duration > 0) {
      const rawTargetBytes = Math.max(0.05, settings.targetMB) * 1024 * 1024;
      const effectiveTargetBytes = keepingSameFormat ? Math.min(rawTargetBytes, item.size) : rawTargetBytes;
      const targetBits = effectiveTargetBytes * 0.92 * 8;
      audioBitrateKbps = Math.max(48, Math.min(320, Math.floor(targetBits / duration / 1000)));
    } else if (outputExt !== 'wav' && keepingSameFormat && duration > 0) {
      const inputKbps = (item.size * 8) / duration / 1000;
      audioBitrateKbps = Math.min(audioBitrateKbps, Math.max(48, Math.floor(inputKbps * 0.85)));
    }

    if (outputExt === 'mp3') {
      args.push('-c:a', 'libmp3lame', '-b:a', `${audioBitrateKbps}k`);
    } else if (outputExt === 'ogg') {
      args.push('-c:a', 'libvorbis', '-b:a', `${audioBitrateKbps}k`);
    } else if (outputExt === 'm4a') {
      args.push('-c:a', 'aac', '-b:a', `${audioBitrateKbps}k`);
    } else if (outputExt === 'wav') {
      args.push('-c:a', 'pcm_s16le');
    }
  } else if (outputExt === 'gif') {
    const scaleWidth =
      item.resize === '720p' ? 720 : item.resize === '1080p' ? 960 : 640;
    const fps = settings.mode === 'max' ? 10 : 12;
    args.push(
      '-vf',
      `fps=${fps},scale='min(${scaleWidth},iw)':-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`,
      '-loop',
      '0'
    );
  } else {
    // Video output: MP4 or WebM
    const scaleFilter = getScaleFilter(item.resize);
    if (scaleFilter) {
      args.push('-vf', scaleFilter);
    }

    const duration = item.metadata.duration || 0;
    const audioKbps = settings.mode === 'max' ? 96 : 128;

    if (settings.mode === 'target' && duration > 0) {
      const rawTargetBytes = Math.max(0.1, settings.targetMB) * 1024 * 1024;
      const effectiveTargetBytes =
        keepingSameFormat && keepingOriginalDimensions ? Math.min(rawTargetBytes, item.size) : rawTargetBytes;
      const totalKbps = (effectiveTargetBytes * 0.92 * 8) / duration / 1000;
      const safeAudio = Math.min(audioKbps, Math.max(48, Math.floor(totalKbps * 0.15)));
      const videoKbps = Math.max(120, Math.floor(totalKbps - safeAudio));

      if (outputExt === 'webm') {
        args.push(
          '-c:v', 'libvpx-vp9',
          '-b:v', `${videoKbps}k`,
          '-deadline', 'realtime',
          '-cpu-used', '4',
          '-c:a', 'libopus',
          '-b:a', `${safeAudio}k`
        );
      } else {
        args.push(
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-pix_fmt', 'yuv420p',
          '-b:v', `${videoKbps}k`,
          '-maxrate', `${Math.round(videoKbps * 1.25)}k`,
          '-bufsize', `${Math.round(videoKbps * 2)}k`,
          '-movflags', '+faststart',
          '-c:a', 'aac',
          '-b:a', `${safeAudio}k`
        );
      }
    } else if (outputExt === 'webm') {
      const crf = settings.mode === 'max' ? '40' : '32';
      args.push(
        '-c:v', 'libvpx-vp9',
        '-crf', crf,
        '-b:v', '0',
        '-deadline', 'realtime',
        '-cpu-used', '4',
        '-c:a', 'libopus',
        '-b:a', `${audioKbps}k`
      );
    } else {
      const crf = settings.mode === 'max' ? '32' : '26';
      args.push(
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-pix_fmt', 'yuv420p',
        '-crf', crf,
        '-movflags', '+faststart',
        '-c:a', 'aac',
        '-b:a', `${audioKbps}k`
      );
    }
  }

  args.push('-y', outName);

  currentProgressHandler = (ratio) => {
    onProgress(Math.max(5, Math.min(98, Math.round(ratio * 100))), 'Encoding…');
  };

  try {
    onProgress(3, 'Writing to local memory…');
    await ff.writeFile(inputName, await fetchFile(item.file));

    const exitCode = await ff.exec(args);
    if (exitCode !== 0) {
      throw new Error(`FFmpeg exited with code ${exitCode}`);
    }

    // Free input from WASM MEMFS before reading output to avoid memory overlap & GC thrashing
    await ff.deleteFile(inputName).catch(() => {});

    onProgress(99, 'Finalizing…');
    const data = await ff.readFile(outName);
    await ff.deleteFile(outName).catch(() => {});
    const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
    const buffer =
      bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? (bytes.buffer as ArrayBuffer)
        : (bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    const blob = new Blob([buffer], { type: extToOutputMime(outputExt) });

    if (keepingSameFormat && keepingOriginalDimensions && blob.size >= item.file.size) {
      onProgress(100);
      return {
        blob: item.file,
        outputName: item.name,
        outputExt,
        alreadyOptimal: true,
      };
    }

    onProgress(100);
    return {
      blob,
      outputName: buildOutputFilename(item.name, outputExt),
      outputExt,
    };
  } finally {
    currentProgressHandler = null;
    await ff.deleteFile(inputName).catch(() => {});
    await ff.deleteFile(outName).catch(() => {});
  }
}
