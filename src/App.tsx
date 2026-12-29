import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlBar } from './components/ControlBar';
import { Dropzone } from './components/Dropzone';
import { FileQueue } from './components/FileQueue';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import type { MascotMood } from './components/ThemeMascot';
import { processMediaWithFFmpeg, releaseFFmpeg } from './engine/ffmpegProcessor';
import { processImage } from './engine/imageProcessor';
import { detectMediaKind, getExtension, inferExtensionFromFile, probeMediaMetadata } from './engine/metadata';
import { downloadAllAsZip, triggerDownload } from './engine/zipExport';
import type { GlobalSettings, OutputFormat, QueueItem, ResizeOption } from './types/media';

const DEFAULT_SETTINGS: GlobalSettings = {
  mode: 'balanced',
  targetMB: 20,
  stripExif: true,
};

const LARGE_FILE_THRESHOLD = 400 * 1024 * 1024;

function makeId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function App() {
  const [settings, setSettings] = useState<GlobalSettings>(DEFAULT_SETTINGS);
  const [items, setItems] = useState<QueueItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [justFinished, setJustFinished] = useState(false);
  const [windowDragging, setWindowDragging] = useState(false);
  const [draggingCookie, setDraggingCookie] = useState(false);
  const [fedTrigger, setFedTrigger] = useState(0);
  const [teasedTrigger, setTeasedTrigger] = useState(0);
  const [snatchedTrigger, setSnatchedTrigger] = useState(0);
  const [walkoutTrigger, setWalkoutTrigger] = useState(0);
  const [baitReturnTrigger, setBaitReturnTrigger] = useState(0);
  const [mascotGone, setMascotGone] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const dragDepthRef = useRef(0);
  const doneTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const itemsRef = useRef<QueueItem[]>(items);
  const settingsRef = useRef<GlobalSettings>(settings);
  const isProcessingRef = useRef(isProcessing);

  const triggerDoneMood = useCallback(() => {
    setJustFinished(true);
    if (doneTimerRef.current) window.clearTimeout(doneTimerRef.current);
    doneTimerRef.current = window.setTimeout(() => {
      setJustFinished(false);
    }, 2400);
  }, []);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    isProcessingRef.current = isProcessing;
  }, [isProcessing]);

  // Revoke object URLs and clear timers on unmount
  useEffect(() => {
    return () => {
      if (doneTimerRef.current) window.clearTimeout(doneTimerRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      releaseFFmpeg();
      for (const item of itemsRef.current) {
        if (item.metadata.thumbnailUrl) {
          URL.revokeObjectURL(item.metadata.thumbnailUrl);
        }
      }
    };
  }, []);

  const showNotice = useCallback((msg: string, ms = 5000) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, ms);
  }, []);

  const addFiles = useCallback(
    async (incoming: FileList | File[]) => {
      dragDepthRef.current = 0;
      setWindowDragging(false);

      const fileArray = Array.from(incoming);
      if (fileArray.length === 0) return;

      const accepted: QueueItem[] = [];
      let skipped = 0;
      let hasLargeMedia = false;

      for (const file of fileArray) {
        const kind = detectMediaKind(file);
        if (!kind) {
          skipped += 1;
          continue;
        }
        if (kind !== 'image' && file.size > LARGE_FILE_THRESHOLD) {
          hasLargeMedia = true;
        }
        const ext = inferExtensionFromFile(file);
        const rawName = file.name.trim();
        const safeExt = ext !== 'bin' ? ext : kind === 'image' ? 'png' : kind === 'video' ? 'mp4' : 'mp3';
        const name = rawName
          ? getExtension(rawName)
            ? rawName
            : `${rawName}.${safeExt}`
          : `clipboard_${Date.now()}.${safeExt}`;

        accepted.push({
          id: makeId(),
          file,
          name,
          ext: safeExt,
          kind,
          size: file.size,
          format: 'original',
          resize: 'original',
          metadata: {},
          status: 'ready',
          progress: 0,
        });
      }

      if (skipped > 0 && hasLargeMedia) {
        showNotice(
          `Skipped ${skipped} unsupported ${skipped === 1 ? 'file' : 'files'}. Large file (>400 MB): browser WebAssembly memory caps around ~2 GB, so very large videos may run slowly or fail.`,
          7000
        );
      } else if (skipped > 0) {
        showNotice(`Skipped ${skipped} unsupported ${skipped === 1 ? 'file' : 'files'}.`, 4000);
      } else if (hasLargeMedia) {
        showNotice(
          'Large file (>400 MB): browser WebAssembly memory caps around ~2 GB, so very large videos may run slowly or fail.',
          7000
        );
      }

      if (accepted.length === 0) return;

      setItems((prev) => [...prev, ...accepted]);

      // Probe real metadata & thumbnails asynchronously
      for (const item of accepted) {
        probeMediaMetadata(item.file, item.kind).then((metadata) => {
          setItems((prev) => {
            const exists = prev.some((p) => p.id === item.id);
            if (!exists) {
              if (metadata.thumbnailUrl) URL.revokeObjectURL(metadata.thumbnailUrl);
              return prev;
            }
            return prev.map((p) => (p.id === item.id ? { ...p, metadata } : p));
          });
        });
      }
    },
    [showNotice]
  );

  // Global clipboard paste support (images)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length > 0) {
        addFiles(files);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [addFiles]);

  // Global window drag-and-drop overlay
  useEffect(() => {
    const resetDrag = () => {
      dragDepthRef.current = 0;
      setWindowDragging(false);
    };
    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setWindowDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setWindowDragging(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      resetDrag();
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resetDrag();
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', resetDrag);
    window.addEventListener('blur', resetDrag);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', resetDrag);
      window.removeEventListener('blur', resetDrag);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [addFiles]);

  const updateSettings = useCallback((patch: Partial<GlobalSettings>) => {
    if (isProcessingRef.current) return;
    const curr = settingsRef.current;
    const next: GlobalSettings = { ...curr, ...patch };
    if (
      next.mode === curr.mode &&
      next.targetMB === curr.targetMB &&
      next.stripExif === curr.stripExif
    ) {
      return;
    }
    settingsRef.current = next;
    setSettings(next);
    setItems((prev) =>
      prev.map((item) =>
        item.status === 'done'
          ? {
              ...item,
              status: 'ready',
              progress: 0,
              statusNote: undefined,
              outputBlob: undefined,
              outputName: undefined,
              outputExt: undefined,
            }
          : item
      )
    );
  }, []);

  const handleUpdateItemFormat = useCallback((id: string, format: OutputFormat) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id && item.format !== format
          ? {
              ...item,
              format,
              status: item.status === 'done' || item.status === 'error' ? 'ready' : item.status,
              progress: item.status === 'done' ? 0 : item.progress,
              statusNote: undefined,
              outputBlob: undefined,
              outputName: undefined,
              outputExt: undefined,
              error: undefined,
            }
          : item
      )
    );
  }, []);

  const handleUpdateItemResize = useCallback((id: string, resize: ResizeOption) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id && item.resize !== resize
          ? {
              ...item,
              resize,
              status: item.status === 'done' || item.status === 'error' ? 'ready' : item.status,
              progress: item.status === 'done' ? 0 : item.progress,
              statusNote: undefined,
              outputBlob: undefined,
              outputName: undefined,
              outputExt: undefined,
              error: undefined,
            }
          : item
      )
    );
  }, []);

  const patchItem = useCallback((id: string, patch: Partial<QueueItem>) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const runSingleItem = useCallback(
    async (item: QueueItem, currentSettings: GlobalSettings) => {
      patchItem(item.id, {
        status: 'processing',
        progress: 5,
        statusNote: 'Starting…',
        error: undefined,
      });
      try {
        const result =
          item.kind === 'image'
            ? await processImage(item, currentSettings, (progress, note) =>
                patchItem(item.id, { status: 'processing', progress, statusNote: note })
              )
            : await processMediaWithFFmpeg(
                item,
                currentSettings,
                (progress, note) =>
                  patchItem(item.id, { status: 'processing', progress, statusNote: note }),
                (loading, note) =>
                  patchItem(item.id, {
                    status: loading ? 'loading-engine' : 'processing',
                    statusNote: note,
                  })
              );

        patchItem(item.id, {
          status: 'done',
          progress: 100,
          statusNote:
            'alreadyOptimal' in result && result.alreadyOptimal ? 'Already optimal' : undefined,
          outputBlob: result.blob,
          outputName: result.outputName,
          outputExt: result.outputExt,
        });
        return true;
      } catch (err) {
        patchItem(item.id, {
          status: 'error',
          progress: 0,
          statusNote: undefined,
          error: err instanceof Error ? err.message : 'Unexpected conversion error',
        });
        return false;
      }
    },
    [patchItem]
  );

  const handleProcessOne = useCallback(
    async (id: string) => {
      const target = itemsRef.current.find((i) => i.id === id);
      if (!target || isProcessingRef.current) return;
      isProcessingRef.current = true;
      setIsProcessing(true);
      try {
        const fresh = itemsRef.current.find((i) => i.id === id) ?? target;
        const ok = await runSingleItem(fresh, settingsRef.current);
        if (ok) triggerDoneMood();
      } finally {
        releaseFFmpeg();
        isProcessingRef.current = false;
        setIsProcessing(false);
      }
    },
    [runSingleItem, triggerDoneMood]
  );

  const handleProcessAll = useCallback(async () => {
    const queue = itemsRef.current.filter((i) => i.status !== 'done');
    if (queue.length === 0 || isProcessingRef.current) return;
    isProcessingRef.current = true;
    setIsProcessing(true);
    const activeSettings = settingsRef.current;
    let anySucceeded = false;
    try {
      const orderedIds = [
        ...queue.filter((i) => i.kind === 'image').map((i) => i.id),
        ...queue.filter((i) => i.kind !== 'image').map((i) => i.id),
      ];
      for (const id of orderedIds) {
        const fresh = itemsRef.current.find((i) => i.id === id);
        if (!fresh || fresh.status === 'done') continue;
        const ok = await runSingleItem(fresh, activeSettings);
        if (ok) anySucceeded = true;
      }
      if (anySucceeded) triggerDoneMood();
    } finally {
      releaseFFmpeg();
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  }, [runSingleItem, triggerDoneMood]);

  const handleDownloadOne = useCallback((item: QueueItem) => {
    if (item.outputBlob && item.outputName) {
      triggerDownload(item.outputBlob, item.outputName);
    }
  }, []);

  const handleDownloadZip = useCallback(async () => {
    await downloadAllAsZip(itemsRef.current);
  }, []);

  const handleRemove = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.metadata.thumbnailUrl) {
        URL.revokeObjectURL(target.metadata.thumbnailUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  }, []);

  const handleClearAll = useCallback(() => {
    setItems((prev) => {
      for (const item of prev) {
        if (item.metadata.thumbnailUrl) {
          URL.revokeObjectURL(item.metadata.thumbnailUrl);
        }
      }
      return [];
    });
  }, []);

  const handleFeedMascot = useCallback(() => {
    setFedTrigger((n) => n + 1);
  }, []);

  const handleTeaseMascot = useCallback(() => {
    setTeasedTrigger((n) => n + 1);
  }, []);

  const handleSnatchMascot = useCallback(() => {
    setSnatchedTrigger((n) => n + 1);
  }, []);

  const handleWalkoutMascot = useCallback(() => {
    setWalkoutTrigger((n) => n + 1);
  }, []);

  const handleBaitReturnMascot = useCallback(() => {
    setBaitReturnTrigger((n) => n + 1);
  }, []);

  const hasFiles = items.length > 0;
  const completedCount = items.filter((i) => i.status === 'done' && i.outputBlob).length;
  const canProcess = items.some((i) => i.status !== 'done');
  const mascotMood: MascotMood = draggingCookie
    ? 'hungry'
    : windowDragging
    ? 'dragging'
    : isProcessing
    ? 'processing'
    : justFinished
    ? 'done'
    : 'idle';

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-clip">
      <Header
        mascotMood={mascotMood}
        fedTrigger={fedTrigger}
        teasedTrigger={teasedTrigger}
        snatchedTrigger={snatchedTrigger}
        walkoutTrigger={walkoutTrigger}
        baitReturnTrigger={baitReturnTrigger}
        onMascotGoneChange={setMascotGone}
      />

      <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-8 py-5 sm:py-7 flex flex-col gap-4 sm:gap-5">
        {hasFiles && (
          <ControlBar
            settings={settings}
            onChange={updateSettings}
            onProcessAll={handleProcessAll}
            onDownloadZip={handleDownloadZip}
            isProcessing={isProcessing}
            canProcess={canProcess}
            completedCount={completedCount}
          />
        )}

        {notice && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
            {notice}
          </div>
        )}

        <FileQueue
          items={items}
          settings={settings}
          onUpdateFormat={handleUpdateItemFormat}
          onUpdateResize={handleUpdateItemResize}
          onProcessOne={handleProcessOne}
          onDownloadOne={handleDownloadOne}
          onRemove={handleRemove}
          onClearAll={handleClearAll}
          isProcessing={isProcessing}
        />

        <Dropzone hasFiles={hasFiles} onFilesSelected={addFiles} />
      </main>

      <Footer
        mascotGone={mascotGone}
        onFeedMascot={handleFeedMascot}
        onTeaseMascot={handleTeaseMascot}
        onSnatchMascot={handleSnatchMascot}
        onWalkoutMascot={handleWalkoutMascot}
        onBaitReturnMascot={handleBaitReturnMascot}
        onCookieDragChange={setDraggingCookie}
      />

      {windowDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 bg-swiss-ink/5 dark:bg-swiss-dark-ink/5 backdrop-blur-[2px] flex items-center justify-center p-6">
          <div className="rounded-2xl border-2 border-dashed border-swiss-ink dark:border-swiss-dark-ink bg-swiss-white/95 dark:bg-swiss-dark-surface/95 px-10 py-8 shadow-xl text-center">
            <p className="text-base font-semibold text-swiss-ink dark:text-swiss-dark-ink">
              Drop files to add to Press queue
            </p>
            <p className="text-xs text-swiss-muted dark:text-swiss-dark-muted mt-1">
              Images, video, and audio
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
