import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Play,
  X,
} from 'lucide-react';
import {
  buildFileSpecs,
  estimateOutputSize,
  formatBytes,
  formatSavingsPercent,
} from '../engine/metadata';
import {
  AUDIO_FORMATS,
  FORMAT_OPTIONS_BY_KIND,
  RESIZE_OPTIONS,
  type GlobalSettings,
  type OutputFormat,
  type QueueItem,
  type ResizeOption,
} from '../types/media';
import { CustomSelect } from './CustomSelect';

interface FileRowProps {
  item: QueueItem;
  settings: GlobalSettings;
  onUpdateFormat: (id: string, format: OutputFormat) => void;
  onUpdateResize: (id: string, resize: ResizeOption) => void;
  onProcessOne: (id: string) => void;
  onDownloadOne: (item: QueueItem) => void;
  onRemove: (id: string) => void;
  busyGlobal: boolean;
}

const KIND_LABELS = {
  video: 'Video',
  image: 'Image',
  audio: 'Audio',
} as const;

export function FileRow({
  item,
  settings,
  onUpdateFormat,
  onUpdateResize,
  onProcessOne,
  onDownloadOne,
  onRemove,
  busyGlobal,
}: FileRowProps) {
  const isDone = item.status === 'done' && item.outputBlob;
  const isWorking = item.status === 'processing' || item.status === 'loading-engine';
  const isError = item.status === 'error';

  const nextSize = isDone ? item.outputBlob!.size : estimateOutputSize(item, settings);
  const { label: pctLabel, isSmaller } = formatSavingsPercent(item.size, nextSize);
  const specs = buildFileSpecs(item, settings);
  const formatOptions = FORMAT_OPTIONS_BY_KIND[item.kind];
  const showResize = item.kind !== 'audio' && !AUDIO_FORMATS.has(item.format);

  return (
    <div className="px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 lg:gap-4 hover:bg-swiss-paper/50 dark:hover:bg-swiss-dark-subtle/40 transition-colors">
      {/* Left: Thumbnail/icon + info */}
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <div className="w-10 h-10 rounded-lg bg-swiss-subtle dark:bg-swiss-dark-subtle border border-swiss-line dark:border-swiss-dark-line flex items-center justify-center text-swiss-ink dark:text-swiss-dark-ink shrink-0 overflow-hidden">
          {item.metadata.thumbnailUrl ? (
            <img
              src={item.metadata.thumbnailUrl}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : item.kind === 'video' ? (
            <Film className="w-4.5 h-4.5" strokeWidth={1.9} />
          ) : item.kind === 'image' ? (
            <ImageIcon className="w-4.5 h-4.5" strokeWidth={1.9} />
          ) : (
            <AudioLines className="w-4.5 h-4.5" strokeWidth={1.9} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="text-sm font-semibold text-swiss-ink dark:text-swiss-dark-ink tracking-tight truncate"
              title={item.name}
            >
              {item.name}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-swiss-subtle dark:bg-swiss-dark-subtle text-swiss-muted dark:text-swiss-dark-muted text-[11px] font-medium shrink-0">
              {KIND_LABELS[item.kind]}
            </span>
          </div>

          {isWorking ? (
            <div className="mt-1.5 flex items-center gap-2.5">
              <div className="h-1.5 w-36 sm:w-48 rounded-full bg-swiss-subtle dark:bg-swiss-dark-line overflow-hidden">
                <div
                  className="h-full bg-swiss-ink dark:bg-swiss-dark-ink transition-all duration-150"
                  style={{ width: `${Math.max(4, item.progress)}%` }}
                />
              </div>
              <span className="text-[11px] text-swiss-muted dark:text-swiss-dark-muted tabular-nums truncate">
                {item.statusNote || `${item.progress}%`}
              </span>
            </div>
          ) : isError ? (
            <p
              className="text-xs text-red-600 dark:text-red-400 mt-0.5 flex items-center gap-1 truncate"
              title={item.error}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{item.error || 'Conversion failed'}</span>
            </p>
          ) : (
            <p className="text-xs text-swiss-dim dark:text-swiss-dark-dim mt-0.5 tabular-nums truncate">
              {specs || item.ext.toUpperCase()}
              {isDone && item.outputExt ? ` · Saved as ${item.outputExt.toUpperCase()}` : ''}
              {isDone && item.statusNote ? ` · ${item.statusNote}` : ''}
            </p>
          )}
        </div>
      </div>

      {/* Right: Per-file controls + size delta + actions */}
      <div className="flex items-center justify-between lg:justify-end gap-3 sm:gap-4 flex-wrap lg:flex-nowrap shrink-0 pl-0 sm:pl-13.5 lg:pl-0">
        {/* Per-file Format & Resize selectors */}
        <div
          className={`flex items-center gap-2 ${
            isWorking || busyGlobal ? 'opacity-50 pointer-events-none' : ''
          }`}
        >
          <CustomSelect
            value={item.format}
            options={formatOptions}
            onChange={(format) => onUpdateFormat(item.id, format)}
            ariaLabel={`Output format for ${item.name}`}
            size="sm"
            minMenuWidth="130px"
            align="right"
          />

          {showResize && (
            <CustomSelect
              value={item.resize}
              options={RESIZE_OPTIONS}
              onChange={(resize) => onUpdateResize(item.id, resize)}
              ariaLabel={`Resize for ${item.name}`}
              size="sm"
              minMenuWidth="136px"
              align="right"
            />
          )}
        </div>

        {/* Size delta */}
        <div className="flex items-center gap-2 text-xs tabular-nums">
          <span className="text-swiss-dim dark:text-swiss-dark-dim">{formatBytes(item.size)}</span>
          <ArrowRight className="w-3 h-3 text-swiss-dim dark:text-swiss-dark-dim" />
          <span className="text-swiss-ink dark:text-swiss-dark-ink font-semibold">
            {isDone ? formatBytes(nextSize) : `est. ${formatBytes(nextSize)}`}
          </span>
          <span
            className={`px-2 py-0.5 rounded-md font-semibold ${
              !isDone
                ? 'bg-swiss-subtle dark:bg-swiss-dark-subtle text-swiss-muted dark:text-swiss-dark-muted'
                : isSmaller
                ? 'bg-swiss-green-soft dark:bg-swiss-dark-green-soft text-swiss-green dark:text-swiss-dark-green'
                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
            }`}
          >
            {isDone ? pctLabel : `~${pctLabel}`}
          </span>
        </div>

        {/* Row actions */}
        <div className="flex items-center gap-1.5">
          {isDone ? (
            <button
              type="button"
              onClick={() => onDownloadOne(item)}
              className="px-3 py-1.5 rounded-lg border border-swiss-line dark:border-swiss-dark-line-strong hover:border-swiss-ink dark:hover:border-swiss-dark-ink bg-swiss-white dark:bg-swiss-dark-subtle text-xs font-medium text-swiss-ink dark:text-swiss-dark-ink flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
          ) : isWorking ? (
            <button
              type="button"
              disabled
              className="px-3 py-1.5 rounded-lg border border-swiss-line dark:border-swiss-dark-line bg-swiss-subtle dark:bg-swiss-dark-subtle text-xs font-medium text-swiss-muted dark:text-swiss-dark-muted flex items-center gap-1.5 tabular-nums cursor-not-allowed"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{item.progress}%</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busyGlobal}
              onClick={() => onProcessOne(item.id)}
              className="px-3 py-1.5 rounded-lg border border-swiss-line dark:border-swiss-dark-line-strong hover:border-swiss-line-strong dark:hover:border-swiss-dark-muted bg-swiss-white dark:bg-swiss-dark-subtle text-xs font-medium text-swiss-ink dark:text-swiss-dark-ink flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Play className="w-3 h-3" />
              <span>{isError ? 'Retry' : 'Convert'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={isWorking}
            onClick={() => onRemove(item.id)}
            title="Remove file"
            aria-label={`Remove ${item.name}`}
            className="p-1.5 rounded-lg text-swiss-dim dark:text-swiss-dark-dim hover:text-swiss-ink dark:hover:text-swiss-dark-ink hover:bg-swiss-subtle dark:hover:bg-swiss-dark-line transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
