import { FolderArchive, Loader2, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CompressionMode, GlobalSettings, MODE_HINTS } from '../types/media';

interface ControlBarProps {
  settings: GlobalSettings;
  onChange: (patch: Partial<GlobalSettings>) => void;
  onProcessAll: () => void;
  onDownloadZip: () => void;
  isProcessing: boolean;
  canProcess: boolean;
  completedCount: number;
}

const MODES: { id: CompressionMode; label: string }[] = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'max', label: 'Max' },
  { id: 'target', label: 'Target MB' },
];

export function ControlBar({
  settings,
  onChange,
  onProcessAll,
  onDownloadZip,
  isProcessing,
  canProcess,
  completedCount,
}: ControlBarProps) {
  const [targetInput, setTargetInput] = useState(() => String(settings.targetMB));

  useEffect(() => {
    const parsed = parseFloat(targetInput.replace(',', '.'));
    if (parsed !== settings.targetMB) {
      setTargetInput(String(settings.targetMB));
    }
  }, [settings.targetMB]);

  const handleTargetChange = (raw: string) => {
    // Allow clearing completely, digits, and a single decimal separator
    const sanitized = raw.replace(',', '.').replace(/[^0-9.]/g, '');
    const parts = sanitized.split('.');
    const clean = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : sanitized;

    setTargetInput(clean);
    const parsed = parseFloat(clean);
    if (Number.isFinite(parsed) && parsed > 0) {
      onChange({ mode: 'target', targetMB: parsed });
    } else if (settings.mode !== 'target') {
      onChange({ mode: 'target' });
    }
  };

  const handleTargetBlur = () => {
    const parsed = parseFloat(targetInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setTargetInput(String(settings.targetMB));
    } else {
      setTargetInput(String(parsed));
    }
  };

  const isTarget = settings.mode === 'target';

  return (
    <section className="bg-swiss-white dark:bg-swiss-dark-surface border border-swiss-line dark:border-swiss-dark-line rounded-xl p-4 sm:px-5 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 lg:gap-4">
      {/* Left: Compression mode + free Target MB input + Strip EXIF */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 flex-wrap ${
          isProcessing ? 'opacity-55 pointer-events-none' : ''
        }`}
      >
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="grid grid-cols-3 bg-swiss-subtle dark:bg-swiss-dark-subtle p-1 rounded-lg border border-swiss-line dark:border-swiss-dark-line">
            {MODES.map((m) => {
              const active = settings.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => {
                    if (settings.mode !== m.id) onChange({ mode: m.id });
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-swiss-white dark:bg-swiss-dark-surface border border-swiss-line dark:border-swiss-dark-line-strong font-semibold text-swiss-ink dark:text-swiss-dark-ink shadow-xs'
                      : 'border border-transparent font-medium text-swiss-muted dark:text-swiss-dark-muted hover:text-swiss-ink dark:hover:text-swiss-dark-ink'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Freely editable Target MB input */}
          <div
            className={`relative w-24 shrink-0 transition-opacity ${
              isTarget ? 'opacity-100' : 'opacity-55 hover:opacity-85 focus-within:opacity-100'
            }`}
          >
            <input
              type="text"
              inputMode="decimal"
              aria-label="Target size in MB"
              placeholder="MB"
              disabled={isProcessing}
              value={targetInput}
              onFocus={() => {
                if (settings.mode !== 'target') onChange({ mode: 'target' });
              }}
              onChange={(e) => handleTargetChange(e.target.value)}
              onBlur={handleTargetBlur}
              className="w-full rounded-lg bg-swiss-paper dark:bg-swiss-dark-subtle border border-swiss-line-strong dark:border-swiss-dark-line-strong text-xs font-medium text-swiss-ink dark:text-swiss-dark-ink px-2.5 py-2 pr-8 tabular-nums focus:outline-none focus:border-swiss-ink dark:focus:border-swiss-dark-ink focus:ring-2 focus:ring-swiss-ink/10 dark:focus:ring-swiss-dark-ink/20"
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-medium text-swiss-dim dark:text-swiss-dark-dim">
              MB
            </span>
          </div>

          <span className="text-[11px] text-swiss-dim dark:text-swiss-dark-dim hidden xl:inline">
            {MODE_HINTS[settings.mode]}
          </span>
        </div>

        <div className="h-4 w-px bg-swiss-line dark:bg-swiss-dark-line hidden sm:block" />

        <label className="flex items-center gap-2 select-none">
          <input
            type="checkbox"
            disabled={isProcessing}
            checked={settings.stripExif}
            onChange={(e) => onChange({ stripExif: e.target.checked })}
            className="w-4 h-4 rounded accent-swiss-ink dark:accent-swiss-dark-ink border-swiss-line-strong dark:border-swiss-dark-line-strong bg-swiss-white dark:bg-swiss-dark-subtle"
          />
          <span className="text-xs font-medium text-swiss-ink dark:text-swiss-dark-ink whitespace-nowrap">
            Strip EXIF
          </span>
        </label>
      </div>

      {/* Right: Batch Actions (monochrome high-contrast Swiss CTA) */}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onDownloadZip}
          disabled={completedCount === 0 || isProcessing}
          className="w-full sm:w-auto justify-center px-3.5 py-2.5 sm:py-2 rounded-lg bg-swiss-paper dark:bg-swiss-dark-subtle hover:bg-swiss-subtle dark:hover:bg-swiss-dark-line border border-swiss-line-strong dark:border-swiss-dark-line-strong text-xs font-semibold text-swiss-ink dark:text-swiss-dark-ink flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <FolderArchive className="w-3.5 h-3.5 shrink-0" />
          <span>Download ZIP{completedCount > 1 ? ` (${completedCount})` : ''}</span>
        </button>

        <button
          type="button"
          onClick={onProcessAll}
          disabled={!canProcess || isProcessing}
          className="w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 rounded-lg bg-swiss-ink dark:bg-swiss-dark-ink hover:opacity-90 text-swiss-white dark:text-swiss-dark-paper text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-opacity disabled:opacity-30 disabled:cursor-not-allowed"
        >
          {isProcessing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Zap className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{isProcessing ? 'Processing…' : 'Convert & Compress All'}</span>
        </button>
      </div>
    </section>
  );
}
