import { Trash2 } from 'lucide-react';
import { estimateOutputSize, formatBytes, formatSavingsPercent } from '../engine/metadata';
import type { GlobalSettings, OutputFormat, QueueItem, ResizeOption } from '../types/media';
import { FileRow } from './FileRow';

interface FileQueueProps {
  items: QueueItem[];
  settings: GlobalSettings;
  onUpdateFormat: (id: string, format: OutputFormat) => void;
  onUpdateResize: (id: string, resize: ResizeOption) => void;
  onProcessOne: (id: string) => void;
  onDownloadOne: (item: QueueItem) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  isProcessing: boolean;
}

export function FileQueue({
  items,
  settings,
  onUpdateFormat,
  onUpdateResize,
  onProcessOne,
  onDownloadOne,
  onRemove,
  onClearAll,
  isProcessing,
}: FileQueueProps) {
  if (items.length === 0) return null;

  const totalOriginal = items.reduce((sum, item) => sum + item.size, 0);
  const allDone = items.every((i) => i.status === 'done' && i.outputBlob);
  const totalNext = items.reduce(
    (sum, item) =>
      sum +
      (item.status === 'done' && item.outputBlob
        ? item.outputBlob.size
        : estimateOutputSize(item, settings)),
    0
  );
  const { label: totalPct, isSmaller } = formatSavingsPercent(totalOriginal, totalNext);

  return (
    <section className="bg-swiss-white dark:bg-swiss-dark-surface border border-swiss-line dark:border-swiss-dark-line rounded-xl">
      <div className="rounded-t-xl px-4 sm:px-6 py-3.5 border-b border-swiss-line dark:border-swiss-dark-line bg-swiss-paper/60 dark:bg-swiss-dark-subtle/60 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <h1 className="text-xs font-semibold uppercase tracking-wider text-swiss-muted dark:text-swiss-dark-muted">
            Queue
          </h1>
          <span className="text-xs font-medium text-swiss-ink dark:text-swiss-dark-ink bg-swiss-subtle dark:bg-swiss-dark-line px-2 py-0.5 rounded tabular-nums">
            {items.length} {items.length === 1 ? 'file' : 'files'}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-xs text-swiss-muted dark:text-swiss-dark-muted tabular-nums">
            Total: {formatBytes(totalOriginal)} →{' '}
            <span
              className={`font-semibold ${
                !allDone
                  ? 'text-swiss-muted dark:text-swiss-dark-muted'
                  : isSmaller
                  ? 'text-swiss-green dark:text-swiss-dark-green'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {allDone ? `${formatBytes(totalNext)} (${totalPct})` : `est. ${formatBytes(totalNext)} (~${totalPct})`}
            </span>
          </div>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onClearAll}
            title="Clear queue"
            className="text-xs font-medium text-swiss-dim dark:text-swiss-dark-dim hover:text-swiss-ink dark:hover:text-swiss-dark-ink flex items-center gap-1 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Clear</span>
          </button>
        </div>
      </div>

      <div className="divide-y divide-swiss-line dark:divide-swiss-dark-line">
        {items.map((item) => (
          <FileRow
            key={item.id}
            item={item}
            settings={settings}
            onUpdateFormat={onUpdateFormat}
            onUpdateResize={onUpdateResize}
            onProcessOne={onProcessOne}
            onDownloadOne={onDownloadOne}
            onRemove={onRemove}
            busyGlobal={isProcessing}
          />
        ))}
      </div>
    </section>
  );
}
