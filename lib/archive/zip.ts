/**
 * ZIP create/inspect/extract built on fflate's deflate + manual
 * local-header/central-directory handling.
 *
 * Why not just `zipSync`/`unzipSync`: extraction safety needs the
 * central directory *before* any byte is inflated (zip-bomb and
 * path-traversal pre-checks), and creation needs honest per-file
 * progress. The ZIP format (APPNOTE) is small and deterministic, so
 * both directions are implemented explicitly here and round-trip
 * tested — including CRC-32 verification of every extracted entry.
 *
 * Limits are hard caps enforced on declared central-directory sizes
 * AND on actual inflated bytes / CRC, so a lying archive cannot slip
 * past either check. Nothing touches the filesystem or network.
 */
import { ZipDeflate, UnzipInflate } from "fflate";

/** Raw DEFLATE (ZIP method 8 payload) — fflate's ZipDeflate streams the
 *  headerless format ZIP requires; compressSync would emit gzip. */
function deflateRaw(data: Uint8Array, level: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 = 6): Uint8Array {
  const stream = new ZipDeflate("entry", { level });
  const chunks: Uint8Array[] = [];
  stream.ondata = (err, chunk) => {
    if (err) throw err;
    if (chunk) chunks.push(chunk);
  };
  stream.push(data, true);
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

function inflateRaw(data: Uint8Array): Uint8Array {
  const stream = new UnzipInflate();
  const chunks: Uint8Array[] = [];
  stream.ondata = (err, chunk) => {
    if (err) throw err;
    if (chunk) chunks.push(chunk);
  };
  stream.push(data, true);
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** Standard ZIP CRC-32 (IEEE) of the given bytes. */
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export const MAX_ZIP_ENTRIES = 5000;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 256 * 1024 * 1024; // 256 MiB inflated cap
export const MAX_ZIP_ENTRY_BYTES = 128 * 1024 * 1024; // 128 MiB per entry
export const MAX_ZIP_INPUT_BYTES = 512 * 1024 * 1024; // 512 MiB archive cap

export interface ZipEntryInput {
  /** Relative path inside the archive (forward slashes). */
  name: string;
  data: Uint8Array;
}

export interface ZipProgress {
  fileIndex: number;
  fileName: string;
  filesDone: number;
  totalFiles: number;
  inputBytesDone: number;
  totalInputBytes: number;
}

export interface ZipCentralEntry {
  name: string;
  method: number;
  flags: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  /** Path passed sanitization (safe relative path) or null if blocked. */
  safeName: string | null;
  encrypted: boolean;
  supported: boolean;
}

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipError";
  }
}

/** Normalize an archive entry name to a safe relative path, or null. */
export function sanitizeEntryPath(raw: string): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  const unified = raw.replace(/\\/g, "/");
  // Absolute paths, Windows drives and UNC-style prefixes are unsafe.
  if (unified.startsWith("/") || /^[a-zA-Z]:/.test(unified) || unified.startsWith("//")) return null;
  const parts = unified.split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") return null; // traversal: reject the entry outright
    if (part.includes("\0")) return null;
    out.push(part);
  }
  if (!out.length) return null;
  // Trailing slash = directory entry; keep as-is for listing purposes.
  return out.join("/") + (unified.endsWith("/") ? "/" : "");
}

function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.min(2107, Math.max(1980, d.getFullYear()));
  const date = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  return { time, date };
}

const encoder = new TextEncoder();

/** Dedupe entry names by appending " (2)", " (3)", … before the extension. */
function dedupeNames(entries: ZipEntryInput[]): ZipEntryInput[] {
  const seen = new Map<string, number>();
  return entries.map((e) => {
    const count = (seen.get(e.name) ?? 0) + 1;
    seen.set(e.name, count);
    if (count === 1) return e;
    const dot = e.name.lastIndexOf(".");
    const slash = e.name.lastIndexOf("/");
    const name =
      dot > slash && dot > 0
        ? `${e.name.slice(0, dot)} (${count})${e.name.slice(dot)}`
        : `${e.name} (${count})`;
    return { ...e, name };
  });
}

/**
 * Create a ZIP archive in memory. Compression is real deflate (level 6);
 * `onProgress` fires after each file is fully compressed with genuine
 * byte counts. Throws ZipError on oversize/unsupported inputs.
 */
export function createZip(
  inputs: ZipEntryInput[],
  onProgress?: (p: ZipProgress) => void,
  now: Date = new Date()
): Uint8Array {
  if (!inputs.length) throw new ZipError("Add at least one file to archive.");
  if (inputs.length > MAX_ZIP_ENTRIES) throw new ZipError(`A single archive can contain at most ${MAX_ZIP_ENTRIES} files.`);

  const entries: ZipEntryInput[] = [];
  let totalInput = 0;
  for (const input of inputs) {
    const safe = sanitizeEntryPath(input.name);
    if (!safe) throw new ZipError(`Unsafe archive path: ${input.name}`);
    if (input.data.length > 0xffffffff) throw new ZipError("Zip64 archives are not supported for creation here — split very large files.");
    totalInput += input.data.length;
    if (totalInput > MAX_ZIP_INPUT_BYTES) throw new ZipError("The selected files exceed the 512 MiB archive limit.");
    entries.push({ name: safe, data: input.data });
  }
  const deduped = dedupeNames(entries);
  const { time, date } = dosDateTime(now);

  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  let inputDone = 0;

  deduped.forEach((entry, i) => {
    const nameBytes = encoder.encode(entry.name);
    const isDir = entry.name.endsWith("/");
    const raw = isDir ? new Uint8Array(0) : entry.data;
    const method = isDir ? 0 : 8;
    const compressed = method === 8 ? deflateRaw(raw, 6) : raw;
    const crc = crc32(raw) >>> 0;

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed (deflate)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, method, true);
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    chunks.push(local, compressed);

    const cen = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    // extra/comment/disk/int-attrs remain 0; external attrs: dir bit for folders
    cv.setUint32(38, isDir ? 0x10 : 0, true);
    cv.setUint32(42, offset, true);
    cen.set(nameBytes, 46);
    central.push(cen);

    offset += local.length + compressed.length;
    inputDone += raw.length;
    onProgress?.({
      fileIndex: i,
      fileName: entry.name,
      filesDone: i + 1,
      totalFiles: deduped.length,
      inputBytesDone: inputDone,
      totalInputBytes: totalInput,
    });
  });

  const cdStart = offset;
  const cdChunks: Uint8Array[] = [];
  let cdSize = 0;
  for (const c of central) {
    cdChunks.push(c);
    cdSize += c.length;
  }
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, deduped.length, true);
  ev.setUint16(10, deduped.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdStart, true);

  const out = new Uint8Array(offset + cdSize + 22);
  let pos = 0;
  for (const c of [...chunks, ...cdChunks, eocd]) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

/** Parse the ZIP central directory (incl. Zip64 EOCD) without inflating. */
export function parseCentralDirectory(bytes: Uint8Array): ZipCentralEntry[] {
  if (bytes.length < 22) throw new ZipError("This file is too small to be a ZIP archive.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate End-Of-Central-Directory by scanning the tail (comment ≤ 64 KiB).
  const tailMin = Math.max(0, bytes.length - 22 - 0xffff);
  let eocdPos = -1;
  for (let i = bytes.length - 22; i >= tailMin; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const commentLen = view.getUint16(i + 20, true);
      if (i + 22 + commentLen === bytes.length) {
        eocdPos = i;
        break;
      }
    }
  }
  if (eocdPos < 0) throw new ZipError("Could not find the ZIP end-of-central-directory record — the archive may be corrupt or not a ZIP file.");

  let totalEntries = view.getUint16(eocdPos + 10, true);
  let cdSize = view.getUint32(eocdPos + 12, true);
  let cdOffset = view.getUint32(eocdPos + 16, true);

  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    // Zip64 locator sits 20 bytes before the EOCD.
    const locPos = eocdPos - 20;
    if (locPos < 0 || view.getUint32(locPos, true) !== 0x07064b50) throw new ZipError("Zip64 locator missing — archive structures are inconsistent.");
    const z64Pos = Number(view.getBigUint64(locPos + 8, true));
    if (z64Pos + 56 > bytes.length || view.getUint32(z64Pos, true) !== 0x06064b50) throw new ZipError("Zip64 end record is corrupt.");
    totalEntries = Number(view.getBigUint64(z64Pos + 32, true));
    cdSize = Number(view.getBigUint64(z64Pos + 40, true));
    cdOffset = Number(view.getBigUint64(z64Pos + 48, true));
  }
  if (cdOffset + cdSize > bytes.length) throw new ZipError("Central directory points outside the archive — it may be truncated or corrupt.");
  if (totalEntries > MAX_ZIP_ENTRIES) throw new ZipError(`Archive lists ${totalEntries} entries; the limit is ${MAX_ZIP_ENTRIES} for safety.`);

  const decoder = new TextDecoder("utf-8", { fatal: false });
  const entries: ZipCentralEntry[] = [];
  let p = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) throw new ZipError("Central directory is corrupt.");
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const crc = view.getUint32(p + 16, true) >>> 0;
    let comp = view.getUint32(p + 20, true);
    let uncomp = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    let localOffset = view.getUint32(p + 42, true);
    const nameStart = p + 46;
    if (nameStart + nameLen + extraLen + commentLen > bytes.length) throw new ZipError("Central directory entry overruns the archive.");

    // Zip64 extra field (0x0001): values in order uncomp, comp, offset, disk —
    // present only when the corresponding base field is a 0xFFFFFFFF sentinel.
    if (uncomp === 0xffffffff || comp === 0xffffffff || localOffset === 0xffffffff) {
      let q = nameStart + nameLen + 4;
      const extraEnd = nameStart + nameLen + extraLen;
      while (q + 4 <= extraEnd) {
        const tag = view.getUint16(q, true);
        const size = view.getUint16(q + 2, true);
        if (tag === 0x0001) {
          let r = q + 4;
          if (uncomp === 0xffffffff) { uncomp = Number(view.getBigUint64(r, true)); r += 8; }
          if (comp === 0xffffffff) { comp = Number(view.getBigUint64(r, true)); r += 8; }
          if (localOffset === 0xffffffff) { localOffset = Number(view.getBigUint64(r, true)); r += 8; }
          break;
        }
        q += 4 + size;
      }
    }

    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    const encrypted = (flags & 0x1) !== 0;
    const supported = method === 0 || method === 8;
    entries.push({
      name,
      method,
      flags,
      crc32: crc,
      compressedSize: comp,
      uncompressedSize: uncomp,
      localHeaderOffset: localOffset,
      safeName: sanitizeEntryPath(name),
      encrypted,
      supported,
    });
    p = nameStart + nameLen + extraLen + commentLen;
  }
  return entries;
}

export interface ZipInspection {
  entries: ZipCentralEntry[];
  totalCompressed: number;
  totalUncompressed: number;
  blockedCount: number;
  hasEncrypted: boolean;
  hasUnsupported: boolean;
}

/** Parse + safety-audit an archive. Throws ZipError for hard violations. */
export function inspectZip(bytes: Uint8Array): ZipInspection {
  if (bytes.length > MAX_ZIP_INPUT_BYTES) throw new ZipError("Archive exceeds the 512 MiB safety limit.");
  const entries = parseCentralDirectory(bytes);
  let totalCompressed = 0;
  let totalUncompressed = 0;
  let blockedCount = 0;
  let hasEncrypted = false;
  let hasUnsupported = false;
  for (const e of entries) {
    totalCompressed += e.compressedSize;
    totalUncompressed += e.uncompressedSize;
    if (e.uncompressedSize > MAX_ZIP_ENTRY_BYTES) throw new ZipError(`"${e.name}" declares ${e.uncompressedSize} bytes uncompressed — over the per-file safety limit.`);
    if (!e.safeName || e.encrypted || !e.supported) blockedCount++;
    if (e.encrypted) hasEncrypted = true;
    if (!e.supported) hasUnsupported = true;
  }
  if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
    throw new ZipError("Archive expands beyond the 256 MiB safety limit (possible zip bomb) — extraction refused.");
  }
  return { entries, totalCompressed, totalUncompressed, blockedCount, hasEncrypted, hasUnsupported };
}

/** Compressed-data start for an entry, via its local file header. */
function entryDataRange(bytes: Uint8Array, entry: ZipCentralEntry): { start: number; end: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const p = entry.localHeaderOffset;
  if (p + 30 > bytes.length || view.getUint32(p, true) !== 0x04034b50) throw new ZipError(`Local header for "${entry.name}" is corrupt.`);
  const nameLen = view.getUint16(p + 26, true);
  const extraLen = view.getUint16(p + 28, true);
  const start = p + 30 + nameLen + extraLen;
  const end = start + entry.compressedSize;
  if (end > bytes.length) throw new ZipError(`"${entry.name}" is truncated inside the archive.`);
  return { start, end };
}

export interface ExtractedEntry {
  /** Sanitized in-archive path (safe to use as a download name). */
  name: string;
  data: Uint8Array;
}

/**
 * Extract selected entries (by central-directory index; default all
 * extractable ones). Blocked entries (traversal/encrypted/unsupported)
 * are skipped. Every output is length- and CRC-verified.
 */
export function extractZipEntries(
  bytes: Uint8Array,
  selectedIndexes?: Set<number> | null
): ExtractedEntry[] {
  const inspection = inspectZip(bytes);
  const out: ExtractedEntry[] = [];
  let inflatedTotal = 0;

  inspection.entries.forEach((entry, idx) => {
    if (selectedIndexes && !selectedIndexes.has(idx)) return;
    if (!entry.safeName || entry.encrypted || !entry.supported) return;
    if (entry.safeName.endsWith("/")) return; // directory marker
    const { start, end } = entryDataRange(bytes, entry);
    const slice = bytes.subarray(start, end);
    let data: Uint8Array;
    try {
      data = entry.method === 0 ? new Uint8Array(slice) : inflateRaw(slice);
    } catch {
      throw new ZipError(`"${entry.name}" could not be decompressed — the archive data is corrupt.`);
    }
    if (data.length !== entry.uncompressedSize) throw new ZipError(`"${entry.name}" inflated to ${data.length} bytes but the archive declares ${entry.uncompressedSize} — refusing mismatched output.`);
    if ((crc32(data) >>> 0) !== entry.crc32) throw new ZipError(`"${entry.name}" failed its CRC check — refusing corrupt output.`);
    inflatedTotal += data.length;
    if (inflatedTotal > MAX_ZIP_UNCOMPRESSED_BYTES) throw new ZipError("Extraction exceeded the safety limit mid-stream — aborted.");
    out.push({ name: entry.safeName, data });
  });
  return out;
}
