const JPEG_METADATA_MARKERS = new Set([
  0xe1, // APP1 (EXIF / XMP)
  0xed, // APP13 (IPTC / Photoshop)
  0xfe, // COM (Comment)
]);

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_STRIP_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
const PNG_PRESERVE_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt']);

function isExifHeader(bytes: Uint8Array, offset: number, end: number): boolean {
  return (
    offset + 6 <= end &&
    bytes[offset] === 0x45 && // E
    bytes[offset + 1] === 0x78 && // x
    bytes[offset + 2] === 0x69 && // i
    bytes[offset + 3] === 0x66 && // f
    bytes[offset + 4] === 0x00 &&
    bytes[offset + 5] === 0x00
  );
}

function readOrNormalizeTiffOrientation(
  bytes: Uint8Array,
  tiffStart: number,
  end: number,
  normalizeToOne: boolean
): number {
  if (tiffStart + 8 > end) return 1;

  const b0 = bytes[tiffStart];
  const b1 = bytes[tiffStart + 1];
  let littleEndian: boolean;
  if (b0 === 0x49 && b1 === 0x49) {
    littleEndian = true;
  } else if (b0 === 0x4d && b1 === 0x4d) {
    littleEndian = false;
  } else {
    return 1;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) return 1;

  const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
  const ifdStart = tiffStart + ifd0Offset;
  if (ifdStart + 2 > end || ifdStart < tiffStart) return 1;

  const count = view.getUint16(ifdStart, littleEndian);
  for (let i = 0; i < count; i++) {
    const entry = ifdStart + 2 + i * 12;
    if (entry + 12 > end) break;
    const tag = view.getUint16(entry, littleEndian);
    const type = view.getUint16(entry + 2, littleEndian);
    const valueCount = view.getUint32(entry + 4, littleEndian);
    if (tag === 0x0112 && type === 3 && valueCount === 1) {
      const current = view.getUint16(entry + 8, littleEndian);
      if (normalizeToOne && current !== 1) {
        view.setUint16(entry + 8, 1, littleEndian);
      }
      return current;
    }
  }
  return 1;
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? (bytes.buffer as ArrayBuffer)
    : (bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

function isPng(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function isWebp(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  );
}

/**
 * Losslessly strips metadata from JPEG/PNG/WebP bytes if possible without losing pixel orientation.
 * Returns:
 * - `{ blob, stripped: true }` if metadata was found and losslessly removed
 * - `{ blob: original, stripped: false, clean: true }` if no metadata existed in the file
 * - `null` if lossless stripping is unsafe (e.g. EXIF orientation != 1 requires pixel rotation, or unsupported format)
 */
export async function stripImageMetadataLossless(
  original: Blob,
  ext: string
): Promise<{ blob: Blob; stripped: boolean } | null> {
  const normalized = ext === 'jpeg' ? 'jpg' : ext.toLowerCase();
  if (normalized !== 'jpg' && normalized !== 'png' && normalized !== 'webp') {
    return null;
  }

  const bytes = new Uint8Array(await original.arrayBuffer());

  if (normalized === 'jpg' && isJpeg(bytes)) {
    const kept: Uint8Array[] = [bytes.subarray(0, 2)];
    let pos = 2;
    let removedAny = false;

    while (pos < bytes.byteLength) {
      if (bytes[pos] !== 0xff) {
        kept.push(bytes.subarray(pos));
        break;
      }
      const segStart = pos;
      while (pos < bytes.byteLength && bytes[pos] === 0xff) pos++;
      if (pos >= bytes.byteLength) break;

      const marker = bytes[pos++];
      if (marker === 0xd9 || marker === 0xda) {
        kept.push(bytes.subarray(segStart));
        break;
      }
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        kept.push(bytes.subarray(segStart, pos));
        continue;
      }
      if (pos + 2 > bytes.byteLength) {
        return null;
      }
      const segLen = (bytes[pos] << 8) | bytes[pos + 1];
      if (segLen < 2 || pos + segLen > bytes.byteLength) {
        return null;
      }

      const segEnd = pos + segLen;
      if (JPEG_METADATA_MARKERS.has(marker)) {
        if (marker === 0xe1 && isExifHeader(bytes, pos + 2, segEnd)) {
          const orientation = readOrNormalizeTiffOrientation(bytes, pos + 8, segEnd, false);
          if (orientation !== 1) {
            // Removing APP1 without rotating pixels would lose camera orientation
            return null;
          }
        }
        removedAny = true;
      } else {
        kept.push(bytes.subarray(segStart, segEnd));
      }
      pos = segEnd;
    }

    if (!removedAny) {
      return { blob: original, stripped: false };
    }
    const out = concatChunks(kept);
    return { blob: new Blob([toArrayBuffer(out)], { type: 'image/jpeg' }), stripped: true };
  }

  if (normalized === 'png' && isPng(bytes)) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const kept: Uint8Array[] = [bytes.subarray(0, 8)];
    let pos = 8;
    let removedAny = false;

    while (pos + 12 <= bytes.byteLength) {
      const len = view.getUint32(pos, false);
      const chunkEnd = pos + 12 + len;
      if (chunkEnd > bytes.byteLength) return null;

      const type = String.fromCharCode(
        bytes[pos + 4],
        bytes[pos + 5],
        bytes[pos + 6],
        bytes[pos + 7]
      );

      if (PNG_STRIP_CHUNKS.has(type)) {
        if (type === 'eXIf') {
          const orientation = readOrNormalizeTiffOrientation(bytes, pos + 8, pos + 8 + len, false);
          if (orientation !== 1) return null;
        }
        removedAny = true;
      } else {
        kept.push(bytes.subarray(pos, chunkEnd));
      }
      pos = chunkEnd;
      if (type === 'IEND') break;
    }

    if (!removedAny) {
      return { blob: original, stripped: false };
    }
    const out = concatChunks(kept);
    return { blob: new Blob([toArrayBuffer(out)], { type: 'image/png' }), stripped: true };
  }

  if (normalized === 'webp' && isWebp(bytes)) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const kept: Uint8Array[] = [new Uint8Array(bytes.subarray(0, 12))];
    let pos = 12;
    let removedAny = false;
    let vp8xChunk: Uint8Array | null = null;

    while (pos + 8 <= bytes.byteLength) {
      const fourCC = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
      const chunkSize = view.getUint32(pos + 4, true);
      const paddedSize = chunkSize + (chunkSize & 1);
      const chunkEnd = pos + 8 + paddedSize;
      if (chunkEnd > bytes.byteLength) return null;

      if (fourCC === 'EXIF' || fourCC === 'XMP ') {
        if (fourCC === 'EXIF') {
          const payloadStart = pos + 8;
          const payloadEnd = payloadStart + chunkSize;
          const tiffStart = isExifHeader(bytes, payloadStart, payloadEnd)
            ? payloadStart + 6
            : payloadStart;
          const orientation = readOrNormalizeTiffOrientation(bytes, tiffStart, payloadEnd, false);
          if (orientation !== 1) return null;
        }
        removedAny = true;
      } else if (fourCC === 'VP8X' && chunkSize >= 10) {
        const copy = new Uint8Array(bytes.subarray(pos, chunkEnd));
        vp8xChunk = copy;
        kept.push(copy);
      } else {
        kept.push(bytes.subarray(pos, chunkEnd));
      }
      pos = chunkEnd;
    }

    if (!removedAny) {
      return { blob: original, stripped: false };
    }
    if (vp8xChunk) {
      // Clear EXIF (bit 3: 0x08) and XMP (bit 2: 0x04) flags in VP8X header
      vp8xChunk[8] &= ~0x0c;
    }
    const out = concatChunks(kept);
    new DataView(out.buffer, out.byteOffset, out.byteLength).setUint32(4, out.byteLength - 8, true);
    return { blob: new Blob([toArrayBuffer(out)], { type: 'image/webp' }), stripped: true };
  }

  return null;
}

/**
 * Copies EXIF/XMP/IPTC metadata from `source` into `encoded` when format matches (JPEG->JPEG or PNG->PNG),
 * normalizing EXIF Orientation to 1 so Canvas-rotated pixels do not double-rotate.
 */
export async function preserveImageMetadata(
  source: Blob,
  sourceExt: string,
  encoded: Blob,
  targetExt: string
): Promise<Blob> {
  const srcNorm = sourceExt === 'jpeg' ? 'jpg' : sourceExt.toLowerCase();
  const dstNorm = targetExt === 'jpeg' ? 'jpg' : targetExt.toLowerCase();
  if (srcNorm !== dstNorm || (dstNorm !== 'jpg' && dstNorm !== 'png')) {
    return encoded;
  }

  const [srcBuf, dstBuf] = await Promise.all([source.arrayBuffer(), encoded.arrayBuffer()]);
  const srcBytes = new Uint8Array(srcBuf);
  const dstBytes = new Uint8Array(dstBuf);

  if (dstNorm === 'jpg' && isJpeg(srcBytes) && isJpeg(dstBytes)) {
    const metaSegments: Uint8Array[] = [];
    let pos = 2;

    while (pos < srcBytes.byteLength) {
      if (srcBytes[pos] !== 0xff) break;
      const segStart = pos;
      while (pos < srcBytes.byteLength && srcBytes[pos] === 0xff) pos++;
      if (pos >= srcBytes.byteLength) break;

      const marker = srcBytes[pos++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
      if (pos + 2 > srcBytes.byteLength) break;

      const segLen = (srcBytes[pos] << 8) | srcBytes[pos + 1];
      if (segLen < 2 || pos + segLen > srcBytes.byteLength) break;
      const segEnd = pos + segLen;

      if (JPEG_METADATA_MARKERS.has(marker)) {
        const copy = new Uint8Array(srcBytes.subarray(segStart, segEnd));
        if (marker === 0xe1) {
          const payloadOffset = pos + 2 - segStart;
          if (isExifHeader(copy, payloadOffset, copy.byteLength)) {
            readOrNormalizeTiffOrientation(copy, payloadOffset + 6, copy.byteLength, true);
          }
        }
        metaSegments.push(copy);
      }
      pos = segEnd;
    }

    if (metaSegments.length === 0) return encoded;

    // Insert right after APP0 (JFIF) if present at start of output JPEG, otherwise right after SOI
    let insertAt = 2;
    if (
      dstBytes.byteLength >= 6 &&
      dstBytes[2] === 0xff &&
      dstBytes[3] === 0xe0
    ) {
      const app0Len = (dstBytes[4] << 8) | dstBytes[5];
      if (app0Len >= 2 && 4 + app0Len <= dstBytes.byteLength) {
        insertAt = 4 + app0Len;
      }
    }

    const out = concatChunks([
      dstBytes.subarray(0, insertAt),
      ...metaSegments,
      dstBytes.subarray(insertAt),
    ]);
    return new Blob([toArrayBuffer(out)], { type: 'image/jpeg' });
  }

  if (dstNorm === 'png' && isPng(srcBytes) && isPng(dstBytes)) {
    const srcView = new DataView(srcBytes.buffer, srcBytes.byteOffset, srcBytes.byteLength);
    const metaChunks: Uint8Array[] = [];
    let pos = 8;

    while (pos + 12 <= srcBytes.byteLength) {
      const len = srcView.getUint32(pos, false);
      const chunkEnd = pos + 12 + len;
      if (chunkEnd > srcBytes.byteLength) break;

      const type = String.fromCharCode(
        srcBytes[pos + 4],
        srcBytes[pos + 5],
        srcBytes[pos + 6],
        srcBytes[pos + 7]
      );
      if (PNG_PRESERVE_CHUNKS.has(type)) {
        const copy = new Uint8Array(srcBytes.subarray(pos, chunkEnd));
        if (type === 'eXIf') {
          // Note: modifying eXIf orientation requires updating PNG chunk CRC32
          const prev = readOrNormalizeTiffOrientation(copy, 8, 8 + len, true);
          if (prev !== 1) {
            updatePngChunkCrc(copy);
          }
        }
        metaChunks.push(copy);
      }
      pos = chunkEnd;
      if (type === 'IEND') break;
    }

    if (metaChunks.length === 0) return encoded;

    // Insert metadata chunks right before the first IDAT chunk
    const dstView = new DataView(dstBytes.buffer, dstBytes.byteOffset, dstBytes.byteLength);
    let insertAt = dstBytes.byteLength;
    let dpos = 8;
    while (dpos + 12 <= dstBytes.byteLength) {
      const len = dstView.getUint32(dpos, false);
      const chunkEnd = dpos + 12 + len;
      if (chunkEnd > dstBytes.byteLength) break;
      const type = String.fromCharCode(
        dstBytes[dpos + 4],
        dstBytes[dpos + 5],
        dstBytes[dpos + 6],
        dstBytes[dpos + 7]
      );
      if (type === 'IDAT') {
        insertAt = dpos;
        break;
      }
      dpos = chunkEnd;
    }

    if (insertAt === dstBytes.byteLength) return encoded;
    const out = concatChunks([
      dstBytes.subarray(0, insertAt),
      ...metaChunks,
      dstBytes.subarray(insertAt),
    ]);
    return new Blob([toArrayBuffer(out)], { type: 'image/png' });
  }

  return encoded;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function updatePngChunkCrc(chunk: Uint8Array): void {
  if (chunk.byteLength < 12) return;
  let crc = 0xffffffff;
  const crcEnd = chunk.byteLength - 4;
  for (let i = 4; i < crcEnd; i++) {
    crc = CRC_TABLE[(crc ^ chunk[i]) & 0xff] ^ (crc >>> 8);
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength).setUint32(crcEnd, crc, false);
}
