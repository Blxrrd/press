import { UploadCloud } from 'lucide-react';
import { useRef, useState } from 'react';
import { ACCEPTED_EXTENSIONS } from '../types/media';

interface DropzoneProps {
  hasFiles: boolean;
  onFilesSelected: (files: FileList | File[]) => void;
}

const FORMAT_GROUPS = [
  { label: 'Image', items: 'JPG · PNG · WebP · AVIF · HEIC' },
  { label: 'Video', items: 'MP4 · MOV · WebM · MKV · GIF' },
  { label: 'Audio', items: 'MP3 · WAV · FLAC · OGG · M4A' },
] as const;

export function Dropzone({ hasFiles, onFilesSelected }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const openPicker = () => {
    inputRef.current?.click();
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDragging(false);
  };

  return (
    <section
      role="button"
      tabIndex={0}
      onClick={openPicker}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openPicker();
        }
      }}
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragging(false);
        }
      }}
      onDrop={handleDrop}
      className={`rounded-xl border border-dashed transition-colors px-5 sm:px-8 ${
        hasFiles ? 'py-7' : 'flex-1 min-h-[300px] py-12'
      } flex flex-col items-center justify-center text-center gap-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-swiss-ink/30 dark:focus-visible:ring-swiss-dark-ink/30 ${
        dragging
          ? 'border-swiss-ink dark:border-swiss-dark-ink bg-swiss-subtle/80 dark:bg-swiss-dark-subtle/70'
          : 'border-swiss-line-strong dark:border-swiss-dark-line-strong bg-swiss-white dark:bg-swiss-dark-surface hover:border-swiss-ink/60 dark:hover:border-swiss-dark-ink/60'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_EXTENSIONS}
        className="sr-only"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <div className="w-11 h-11 rounded-full bg-swiss-subtle dark:bg-swiss-dark-subtle text-swiss-ink dark:text-swiss-dark-ink flex items-center justify-center border border-swiss-line dark:border-swiss-dark-line">
        <UploadCloud className="w-5 h-5" strokeWidth={1.8} />
      </div>

      <div className="space-y-1">
        <p className="text-sm sm:text-base font-semibold text-swiss-ink dark:text-swiss-dark-ink tracking-tight">
          {hasFiles
            ? 'Drop more video, image, or audio files here'
            : 'Drop video, image, or audio files here'}
        </p>
        <p className="text-xs text-swiss-muted dark:text-swiss-dark-muted">
          Or{' '}
          <span className="text-swiss-ink dark:text-swiss-dark-ink underline underline-offset-2 font-medium">
            browse from your device
          </span>{' '}
          · Paste images with Ctrl+V
        </p>
      </div>

      {!hasFiles && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2 max-w-2xl">
          {FORMAT_GROUPS.map((group) => (
            <div
              key={group.label}
              className="inline-flex items-center gap-2 rounded-lg border border-swiss-line dark:border-swiss-dark-line bg-swiss-paper dark:bg-swiss-dark-paper px-3 py-1.5 text-xs"
            >
              <span className="font-semibold text-swiss-ink dark:text-swiss-dark-ink">
                {group.label}
              </span>
              <span className="text-swiss-dim dark:text-swiss-dark-dim tabular-nums">
                {group.items}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
