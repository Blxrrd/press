export type MediaKind = 'image' | 'video' | 'audio';

export type OutputFormat =
  | 'original'
  | 'mp4'
  | 'webm'
  | 'gif'
  | 'webp'
  | 'jpg'
  | 'png'
  | 'avif'
  | 'mp3'
  | 'ogg'
  | 'm4a'
  | 'wav';

export type CompressionMode = 'balanced' | 'max' | 'target';

export type ResizeOption = 'original' | '1080p' | '720p' | '50%';

export interface GlobalSettings {
  mode: CompressionMode;
  targetMB: number;
  stripExif: boolean;
}

export interface FileMetadata {
  width?: number;
  height?: number;
  duration?: number;
  thumbnailUrl?: string;
}

export type QueueStatus = 'ready' | 'loading-engine' | 'processing' | 'done' | 'error';

export interface QueueItem {
  id: string;
  file: File;
  name: string;
  ext: string;
  kind: MediaKind;
  size: number;
  format: OutputFormat;
  resize: ResizeOption;
  metadata: FileMetadata;
  status: QueueStatus;
  progress: number;
  statusNote?: string;
  outputBlob?: Blob;
  outputName?: string;
  outputExt?: string;
  error?: string;
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

export const IMAGE_FORMAT_OPTIONS: SelectOption<OutputFormat>[] = [
  { value: 'original', label: 'Original' },
  { value: 'webp', label: 'WebP' },
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'avif', label: 'AVIF' },
];

export const VIDEO_FORMAT_OPTIONS: SelectOption<OutputFormat>[] = [
  { value: 'original', label: 'Original' },
  { value: 'mp4', label: 'MP4' },
  { value: 'webm', label: 'WebM' },
  { value: 'gif', label: 'GIF' },
  { value: 'mp3', label: 'MP3', hint: 'Audio' },
  { value: 'ogg', label: 'OGG', hint: 'Audio' },
  { value: 'm4a', label: 'M4A', hint: 'Audio' },
  { value: 'wav', label: 'WAV', hint: 'Audio' },
];

export const AUDIO_FORMAT_OPTIONS: SelectOption<OutputFormat>[] = [
  { value: 'original', label: 'Original' },
  { value: 'mp3', label: 'MP3' },
  { value: 'ogg', label: 'OGG' },
  { value: 'm4a', label: 'M4A' },
  { value: 'wav', label: 'WAV' },
];

export const FORMAT_OPTIONS_BY_KIND: Record<MediaKind, SelectOption<OutputFormat>[]> = {
  image: IMAGE_FORMAT_OPTIONS,
  video: VIDEO_FORMAT_OPTIONS,
  audio: AUDIO_FORMAT_OPTIONS,
};

export const RESIZE_OPTIONS: SelectOption<ResizeOption>[] = [
  { value: 'original', label: 'Original' },
  { value: '1080p', label: '1080p max' },
  { value: '720p', label: '720p max' },
  { value: '50%', label: '50% scale' },
];

export const MODE_HINTS: Record<CompressionMode, string> = {
  balanced: 'visually lossless',
  max: 'smallest size',
  target: 'exact size cap',
};

export const IMAGE_FORMATS = new Set<OutputFormat>(['webp', 'jpg', 'png', 'avif']);
export const VIDEO_FORMATS = new Set<OutputFormat>(['mp4', 'webm', 'gif']);
export const AUDIO_FORMATS = new Set<OutputFormat>(['mp3', 'ogg', 'm4a', 'wav']);

export const ACCEPTED_EXTENSIONS =
  '.jpg,.jpeg,.png,.webp,.avif,.bmp,.gif,.heic,.heif,.mp4,.mov,.webm,.mkv,.avi,.m4v,.mp3,.wav,.flac,.ogg,.m4a,.aac,.opus,image/*,video/*,audio/*';
