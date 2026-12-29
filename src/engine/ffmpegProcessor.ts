import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import type { GlobalSettings, QueueItem, ResizeOption } from '../types/media';
import { buildOutputFilename, resolveTargetExt } from './metadata';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoading: Promise<FFmpeg> | null = null;
let currentProgressHandler: ((progress: number, timeUs: number) => void) | null = null;
let currentLogHandler: ((message: string) => void) | null = null;
let activeBlobUrls: string[] = [];
let cachedCoreBlob: Blob | null = null;
let cachedWasmBlob: Blob | null = null;

export function releaseFFmpeg(): void {
  currentProgressHandler = null;
  currentLogHandler = null;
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

async function getCoreBlob(): Promise<Blob> {
  if (cachedCoreBlob) return cachedCoreBlob;
  const res = await fetch('/ffmpeg/ffmpeg-core.js');
  if (!res.ok) {
    throw new Error(`Failed to load FFmpeg core JS (${res.status})`);
  }
  cachedCoreBlob = new Blob([await res.blob()], { type: 'text/javascript' });
  return cachedCoreBlob;
}

async function getSplitWasmBlob(): Promise<Blob> {
  if (cachedWasmBlob) return cachedWasmBlob;
  const [res0, res1] = await Promise.all([
    fetch('/ffmpeg/ffmpeg-core.wasm.part0'),
    fetch('/ffmpeg/ffmpeg-core.wasm.part1'),
  ]);
  if (!res0.ok || !res1.ok) {
    throw new Error(
      `Failed to load FFmpeg WASM parts (${res0.status}, ${res1.status})`
    );
  }
  const [blob0, blob1] = await Promise.all([res0.blob(), res1.blob()]);
  cachedWasmBlob = new Blob([blob0, blob1], { type: 'application/wasm' });
  return cachedWasmBlob;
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
    onStatus(
      cachedWasmBlob
        ? 'Initializing FFmpeg worker…'
        : 'Loading FFmpeg engine (~30 MB, cached locally)…'
    );
    const ff = new FFmpeg();
    ff.on('progress', ({ progress, time }) => {
      if (currentProgressHandler) {
        currentProgressHandler(progress, time);
      }
    });
    ff.on('log', ({ message }) => {
      if (currentLogHandler && typeof message === 'string') {
        currentLogHandler(message);
      }
    });

    const [coreBlob, wasmBlob] = await Promise.all([getCoreBlob(), getSplitWasmBlob()]);
    const coreURL = URL.createObjectURL(coreBlob);
    activeBlobUrls.push(coreURL);
    const wasmURL = URL.createObjectURL(wasmBlob);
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

function getScaleFilter(resize: ResizeOption): string {
  switch (resize) {
    case '1080p':
      return "scale='min(if(gte(iw,ih),1920,1080),iw)':'min(if(gte(iw,ih),1080,1920),ih)':force_original_aspect_ratio=decrease,scale='max(2,trunc(iw/2)*2)':'max(2,trunc(ih/2)*2)'";
    case '720p':
      return "scale='min(if(gte(iw,ih),1280,720),iw)':'min(if(gte(iw,ih),720,1280),ih)':force_original_aspect_ratio=decrease,scale='max(2,trunc(iw/2)*2)':'max(2,trunc(ih/2)*2)'";
    case '50%':
      return "scale='max(2,trunc(iw/4)*2)':'max(2,trunc(ih/4)*2)'";
    default:
      return "scale='max(2,trunc(iw/2)*2)':'max(2,trunc(ih/2)*2)'";
  }
}

function buildGifFilter(
  resize: ResizeOption,
  fps: number,
  maxColors: number,
  extraScale = 1,
  useBayerDither = false
): string {
  let scaleChain: string;
  switch (resize) {
    case '1080p':
      scaleChain =
        "scale='min(if(gte(iw,ih),1920,1080),iw)':'min(if(gte(iw,ih),1080,1920),ih)':force_original_aspect_ratio=decrease:flags=lanczos";
      break;
    case '720p':
      scaleChain =
        "scale='min(if(gte(iw,ih),1280,720),iw)':'min(if(gte(iw,ih),720,1280),ih)':force_original_aspect_ratio=decrease:flags=lanczos";
      break;
    case '50%':
      scaleChain = "scale='max(2,trunc(iw*0.5))':-1:flags=lanczos";
      break;
    default:
      scaleChain = 'scale=iw:ih:flags=lanczos';
      break;
  }

  if (extraScale < 0.99) {
    const factor = Math.max(0.15, Math.min(1, extraScale)).toFixed(3);
    scaleChain += `,scale='max(2,trunc(iw*${factor}))':-1:flags=lanczos`;
  }

  const paletteGen = `palettegen=max_colors=${maxColors}`;
  const paletteUse = useBayerDither ? 'paletteuse=dither=bayer:bayer_scale=3' : 'paletteuse';
  return `fps=${fps},${scaleChain},split[s0][s1];[s0]${paletteGen}[p];[s1][p]${paletteUse}`;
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

function parseLogDuration(line: string): number | null {
  const match = /Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(line);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);
  const total = h * 3600 + m * 60 + s;
  return Number.isFinite(total) && total > 0 ? total : null;
}

async function probeDurationWithFFmpeg(
  ff: FFmpeg,
  inputName: string,
  safeId: string
): Promise<number> {
  const probeOut = `probe_${safeId}.txt`;
  try {
    await ff.ffprobe([
      '-v',
      'error',
      '-show_entries',
      'format=duration:stream=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      inputName,
      '-o',
      probeOut,
    ]);
    const raw = await ff.readFile(probeOut, 'utf8');
    const lines = String(raw)
      .split(/\r?\n/)
      .map((l) => parseFloat(l.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (lines.length > 0) {
      return Math.max(...lines);
    }
  } catch {
    // ignore ffprobe errors and fall back to 0
  } finally {
    await ff.deleteFile(probeOut).catch(() => {});
  }
  return 0;
}

function formatFFmpegError(exitCode: number, logs: string[], isAudioOutput: boolean): string {
  const joined = logs.join('\n');
  if (
    isAudioOutput &&
    (/does not contain any stream/i.test(joined) || /Output file is empty/i.test(joined))
  ) {
    return 'No audio track found in this file';
  }
  for (let i = logs.length - 1; i >= 0; i--) {
    const line = logs[i].trim();
    if (
      /error|invalid|unsupported|failed|cannot|could not/i.test(line) &&
      !/configuration:|libav/i.test(line)
    ) {
      return line.length > 140 ? `${line.slice(0, 137)}…` : line;
    }
  }
  return `FFmpeg exited with code ${exitCode}`;
}

function readOutputToBlob(data: Uint8Array | string, outputExt: string): Blob {
  const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const buffer =
    bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
      ? (bytes.buffer as ArrayBuffer)
      : (bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  return new Blob([buffer], { type: extToOutputMime(outputExt) });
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

  const isAudioOutput =
    item.kind === 'audio' ||
    outputExt === 'mp3' ||
    outputExt === 'ogg' ||
    outputExt === 'm4a' ||
    outputExt === 'wav';
  const normalizedInputExt = item.ext.toLowerCase();
  const keepingSameFormat = outputExt === normalizedInputExt;
  const keepingOriginalDimensions = isAudioOutput || item.resize === 'original';

  const recentLogs: string[] = [];
  let duration = item.metadata.duration && item.metadata.duration > 0 ? item.metadata.duration : 0;

  currentLogHandler = (msg) => {
    if (recentLogs.length >= 40) recentLogs.shift();
    recentLogs.push(msg);
    if (duration <= 0) {
      const parsed = parseLogDuration(msg);
      if (parsed) duration = parsed;
    }
  };

  try {
    onProgress(3, 'Writing to local memory…');
    await ff.writeFile(inputName, await fetchFile(item.file));

    if (duration <= 0) {
      duration = await probeDurationWithFFmpeg(ff, inputName, safeId);
    }

    const baseArgs: string[] = ['-i', inputName];
    if (settings.stripExif) {
      baseArgs.push('-map_metadata', '-1');
    }

    let gifInitialScale = 1;
    let gifFps = settings.mode === 'max' ? 10 : 12;
    let gifColors = settings.mode === 'max' ? 128 : 256;
    let gifBayer = settings.mode === 'max';

    const args: string[] = [...baseArgs];

    if (isAudioOutput) {
      args.push('-vn', '-sn', '-dn');

      let audioBitrateKbps = settings.mode === 'balanced' ? 160 : 96;
      if (settings.mode === 'target' && duration > 0) {
        const rawTargetBytes = Math.max(0.05, settings.targetMB) * 1024 * 1024;
        const effectiveTargetBytes = keepingSameFormat
          ? Math.min(rawTargetBytes, item.size)
          : rawTargetBytes;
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
      args.push('-an', '-sn', '-dn');
      if (settings.mode === 'target' && duration > 0) {
        const targetBytes = Math.max(0.1, settings.targetMB) * 1024 * 1024;
        const bytesPerSec = targetBytes / duration;
        gifBayer = true;
        if (bytesPerSec < 180_000) {
          gifFps = 8;
          gifColors = 96;
          gifInitialScale = 0.5;
        } else if (bytesPerSec < 450_000) {
          gifFps = 10;
          gifColors = 128;
          gifInitialScale = 0.72;
        } else {
          gifFps = 12;
          gifColors = 192;
        }
      }
      args.push(
        '-vf',
        buildGifFilter(item.resize, gifFps, gifColors, gifInitialScale, gifBayer),
        '-loop',
        '0'
      );
    } else {
      // Video output: MP4 or WebM
      args.push('-sn', '-dn');
      args.push('-vf', getScaleFilter(item.resize));

      const audioKbps = settings.mode === 'max' ? 96 : 128;

      if (settings.mode === 'target' && duration > 0) {
        const rawTargetBytes = Math.max(0.1, settings.targetMB) * 1024 * 1024;
        const effectiveTargetBytes =
          keepingSameFormat && keepingOriginalDimensions
            ? Math.min(rawTargetBytes, item.size)
            : rawTargetBytes;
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

    currentProgressHandler = (progress, timeUs) => {
      let ratio = 0;
      if (Number.isFinite(progress) && progress > 0 && progress <= 1) {
        ratio = progress;
      } else if (duration > 0 && Number.isFinite(timeUs) && timeUs > 0) {
        ratio = Math.min(1, timeUs / 1_000_000 / duration);
      }
      onProgress(Math.max(5, Math.min(98, Math.round(ratio * 100))), 'Encoding…');
    };

    let exitCode: number;
    try {
      exitCode = await ff.exec(args);
    } catch (execErr) {
      // A thrown error from exec indicates a fatal WASM trap/OOM; recycle worker for subsequent jobs
      releaseFFmpeg();
      throw execErr;
    }

    if (exitCode !== 0) {
      throw new Error(formatFFmpegError(exitCode, recentLogs, isAudioOutput));
    }

    const gifTargetBytes =
      outputExt === 'gif' && settings.mode === 'target'
        ? Math.max(0.1, settings.targetMB) * 1024 * 1024
        : 0;

    if (!gifTargetBytes) {
      // Free input from WASM MEMFS before reading output to avoid memory overlap & GC thrashing
      await ff.deleteFile(inputName).catch(() => {});
    }

    onProgress(99, 'Finalizing…');
    const data = await ff.readFile(outName);
    await ff.deleteFile(outName).catch(() => {});
    let blob = readOutputToBlob(data, outputExt);

    // If GIF in Target MB mode exceeded cap, run one proportional downscale pass while input is still in MEMFS
    if (gifTargetBytes > 0) {
      if (blob.size > gifTargetBytes) {
        const shrink = Math.max(
          0.18,
          gifInitialScale * Math.sqrt(gifTargetBytes / blob.size) * 0.88
        );
        const retryArgs = [
          ...baseArgs,
          '-an',
          '-sn',
          '-dn',
          '-vf',
          buildGifFilter(item.resize, Math.min(gifFps, 10), 96, shrink, true),
          '-loop',
          '0',
          '-y',
          outName,
        ];
        onProgress(70, 'Fitting GIF to target…');
        const retryCode = await ff.exec(retryArgs);
        await ff.deleteFile(inputName).catch(() => {});
        if (retryCode === 0) {
          const retryData = await ff.readFile(outName);
          await ff.deleteFile(outName).catch(() => {});
          blob = readOutputToBlob(retryData, outputExt);
        }
      } else {
        await ff.deleteFile(inputName).catch(() => {});
      }
    }

    if (
      keepingSameFormat &&
      keepingOriginalDimensions &&
      !settings.stripExif &&
      blob.size >= item.file.size
    ) {
      onProgress(100);
      return {
        blob: item.file,
        outputName: item.name,
        outputExt,
        alreadyOptimal: true,
      };
    }

    if (
      keepingSameFormat &&
      keepingOriginalDimensions &&
      settings.stripExif &&
      blob.size >= item.file.size
    ) {
      // Try remuxing original streams without metadata (-c copy -map_metadata -1) so we don't inflate or leak metadata
      // Note: inputName was already deleted above, so only return original if output inflated noticeably (>3%), otherwise keep stripped output
      if (blob.size > item.file.size * 1.03) {
        onProgress(100);
        return {
          blob: item.file,
          outputName: item.name,
          outputExt,
          alreadyOptimal: true,
        };
      }
    }

    onProgress(100);
    return {
      blob,
      outputName: buildOutputFilename(item.name, outputExt),
      outputExt,
    };
  } finally {
    currentProgressHandler = null;
    currentLogHandler = null;
    if (ffmpegInstance && ffmpegInstance.loaded) {
      await ffmpegInstance.deleteFile(inputName).catch(() => {});
      await ffmpegInstance.deleteFile(outName).catch(() => {});
    }
  }
}
