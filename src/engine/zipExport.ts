import JSZip from 'jszip';
import type { QueueItem } from '../types/media';

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadAllAsZip(items: QueueItem[]): Promise<void> {
  const completed = items.filter((i) => i.status === 'done' && i.outputBlob && i.outputName);
  if (completed.length === 0) return;

  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const item of completed) {
    let name = item.outputName!;
    const count = usedNames.get(name) ?? 0;
    usedNames.set(name, count + 1);
    if (count > 0) {
      const dot = name.lastIndexOf('.');
      name =
        dot === -1
          ? `${name}_${count + 1}`
          : `${name.slice(0, dot)}_${count + 1}${name.slice(dot)}`;
    }
    zip.file(name, item.outputBlob!);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, 'press-converted.zip');
}
