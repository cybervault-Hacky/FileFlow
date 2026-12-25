/**
 * Advanced PDF page editor operations on pdf-lib: reorder / rotate /
 * delete / duplicate in one verified pass, text & image watermarks,
 * page numbers, and document metadata.
 *
 * Honest limitations (stated in the UI too): pdf-lib cannot encrypt,
 * decrypt, or remove security restrictions — password-protected PDFs
 * are rejected by the loader with a clear message rather than faked.
 * Fonts for watermarks/page numbers use a standard built-in font
 * (Helvetica) so no font files are shipped or fetched.
 */
import type { PdfOutput } from "./types";
import { PdfProcessingError, friendlyPdfError } from "./types";
import { getPdfInfo } from "./pdf-validation";
import { sanitizeStem } from "./pdf-download";

export type Anchor =
  | "top-left" | "top-center" | "top-right"
  | "middle-left" | "center" | "middle-right"
  | "bottom-left" | "bottom-center" | "bottom-right";

export interface PagePlanEntry {
  /** 0-based index into the source document. */
  srcIndex: number;
  /** Clockwise rotation delta in degrees (0/90/180/270). */
  rotateDeg: number;
}

async function loadSource(file: File) {
  const { PDFDocument } = await import("pdf-lib");
  try {
    return await PDFDocument.load(await file.arrayBuffer());
  } catch (err) {
    throw new PdfProcessingError(friendlyPdfError(err, file.name));
  }
}

async function saveVerified(doc: Awaited<ReturnType<typeof loadSource>>, expectedPages: number, what: string): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const bytes = await doc.save({ useObjectStreams: true });
  const check = await PDFDocument.load(bytes);
  if (check.getPageCount() !== expectedPages) {
    throw new PdfProcessingError(`The ${what} didn’t verify (${check.getPageCount()} of ${expectedPages} pages) — nothing was downloaded.`);
  }
  return bytes;
}

function toOutput(bytes: Uint8Array, filename: string, pageCount: number): PdfOutput {
  return {
    blob: new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }),
    filename,
    size: bytes.byteLength,
    pageCount,
  };
}

/**
 * Build a new PDF from a page plan: the sequence defines the final
 * page order (covering reorder, delete-by-omission, and duplicate by
 * repetition), with per-page rotation deltas applied on top of each
 * page's existing rotation.
 */
export async function buildEditedPdf(file: File, sequence: PagePlanEntry[]): Promise<PdfOutput> {
  if (!sequence.length) throw new PdfProcessingError("Keep at least one page in the document.");
  const info = await getPdfInfo(file);
  for (const e of sequence) {
    if (!Number.isInteger(e.srcIndex) || e.srcIndex < 0 || e.srcIndex >= info.pageCount) {
      throw new PdfProcessingError(`Page ${e.srcIndex + 1} doesn’t exist — this document has ${info.pageCount} pages.`);
    }
  }
  const { PDFDocument, degrees } = await import("pdf-lib");
  const src = await loadSource(file);
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, sequence.map((e) => e.srcIndex));
  copied.forEach((page, i) => {
    const delta = ((sequence[i].rotateDeg % 360) + 360) % 360;
    if (delta) page.setRotation(degrees((page.getRotation().angle + delta) % 360));
    out.addPage(page);
  });
  const bytes = await saveVerified(out, sequence.length, "edited PDF");
  return toOutput(bytes, `${sanitizeStem(file.name)}-edited.pdf`, sequence.length);
}

export interface AnchorPoint { x: number; y: number }
export interface AnchorBox { w: number; h: number }

/** Desired centre of an element for a 9-point anchor (PDF coords, origin bottom-left). */
export function anchorCenter(anchor: Anchor, pageW: number, pageH: number, elemW: number, elemH: number, margin: number): AnchorPoint {
  const col = anchor.includes("left") ? margin + elemW / 2 : anchor.includes("right") ? pageW - margin - elemW / 2 : pageW / 2;
  const row = anchor.startsWith("top") ? pageH - margin - elemH / 2 : anchor.startsWith("bottom") ? margin + elemH / 2 : pageH / 2;
  return { x: col, y: row };
}

/** Anchor (bottom-left) point so the rotated element's centre lands on `centre`. */
export function rotatedAnchorPoint(centre: AnchorPoint, elemW: number, elemH: number, rotationDeg: number): AnchorPoint {
  const th = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(th);
  const sin = Math.sin(th);
  const hw = elemW / 2;
  const hh = elemH / 2;
  return { x: centre.x - (hw * cos - hh * sin), y: centre.y - (hw * sin + hh * cos) };
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new PdfProcessingError("Pick a valid colour for the watermark.");
  const n = parseInt(m[1], 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

export interface TextWatermarkOptions {
  text: string;
  fontSize: number;
  colorHex: string;
  opacity: number; // 0..1
  rotationDeg: number;
  anchor: Anchor;
  /** 1-based pages to stamp; undefined = all pages. */
  pages?: number[];
}

/** Stamp a text watermark on the chosen pages (default: every page). */
export async function applyTextWatermark(file: File, opts: TextWatermarkOptions): Promise<PdfOutput> {
  const text = opts.text.trim().slice(0, 120);
  if (!text) throw new PdfProcessingError("Type the watermark text first.");
  const info = await getPdfInfo(file);
  const { PDFDocument, StandardFonts, rgb, degrees } = await import("pdf-lib");
  const doc = await loadSource(file);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const { r, g, b } = hexToRgb(opts.colorHex);
  const opacity = Math.min(1, Math.max(0, opts.opacity));
  const textW = font.widthOfTextAtSize(text, opts.fontSize);
  const margin = 36;

  const targets = opts.pages?.length ? opts.pages : Array.from({ length: info.pageCount }, (_, i) => i + 1);
  for (const p1 of targets) {
    if (p1 < 1 || p1 > info.pageCount) throw new PdfProcessingError(`Page ${p1} doesn’t exist in this document.`);
    const page = doc.getPage(p1 - 1);
    const { width, height } = page.getSize();
    const centre = anchorCenter(opts.anchor, width, height, textW, opts.fontSize, margin);
    const at = rotatedAnchorPoint(centre, textW, opts.fontSize, opts.rotationDeg);
    page.drawText(text, {
      x: at.x,
      y: at.y,
      size: opts.fontSize,
      font,
      color: rgb(r, g, b),
      opacity,
      rotate: degrees(opts.rotationDeg),
    });
  }
  const bytes = await saveVerified(doc, info.pageCount, "watermarked PDF");
  return toOutput(bytes, `${sanitizeStem(file.name)}-watermarked.pdf`, info.pageCount);
}

export interface ImageWatermarkOptions {
  /** Display width in PDF points; null = 160pt or 30% of page width, whichever smaller. */
  widthPt: number | null;
  opacity: number;
  rotationDeg: number;
  anchor: Anchor;
  pages?: number[];
}

/** Stamp an image (PNG or JPEG) watermark on the chosen pages. */
export async function applyImageWatermark(file: File, imageBytes: Uint8Array, opts: ImageWatermarkOptions): Promise<PdfOutput> {
  const info = await getPdfInfo(file);
  const { PDFDocument, degrees } = await import("pdf-lib");
  const doc = await loadSource(file);
  const isPng = imageBytes[0] === 0x89 && imageBytes[1] === 0x50;
  let embedded;
  try {
    embedded = isPng ? await doc.embedPng(imageBytes) : await doc.embedJpg(imageBytes);
  } catch {
    throw new PdfProcessingError("That logo image couldn’t be embedded — use a PNG or JPEG.");
  }
  const opacity = Math.min(1, Math.max(0, opts.opacity));
  const margin = 36;
  const targets = opts.pages?.length ? opts.pages : Array.from({ length: info.pageCount }, (_, i) => i + 1);

  for (const p1 of targets) {
    if (p1 < 1 || p1 > info.pageCount) throw new PdfProcessingError(`Page ${p1} doesn’t exist in this document.`);
    const page = doc.getPage(p1 - 1);
    const { width: pageW, height: pageH } = page.getSize();
    const w = opts.widthPt && opts.widthPt > 0 ? Math.min(opts.widthPt, pageW - margin * 2) : Math.min(160, pageW * 0.3);
    const h = (embedded.height / embedded.width) * w;
    const centre = anchorCenter(opts.anchor, pageW, pageH, w, h, margin);
    const at = rotatedAnchorPoint(centre, w, h, opts.rotationDeg);
    page.drawImage(embedded, { x: at.x, y: at.y, width: w, height: h, opacity, rotate: degrees(opts.rotationDeg) });
  }
  const bytes = await saveVerified(doc, info.pageCount, "watermarked PDF");
  return toOutput(bytes, `${sanitizeStem(file.name)}-watermarked.pdf`, info.pageCount);
}

export type PageNumberAnchor = Exclude<Anchor, "center">;

export interface PageNumberOptions {
  /** Tokens: {n} = page number (from startAt), {total} = page count. */
  template: string;
  anchor: PageNumberAnchor;
  fontSize: number;
  colorHex: string;
  startAt: number;
}

/** Pure formatter (unit-tested): substitutes {n} and {total}. */
export function formatPageNumber(template: string, n: number, total: number): string {
  return template.replaceAll("{n}", String(n)).replaceAll("{total}", String(total)).slice(0, 80);
}

export async function applyPageNumbers(file: File, opts: PageNumberOptions): Promise<PdfOutput> {
  const template = opts.template.trim();
  if (!template) throw new PdfProcessingError("Choose a page-number format first.");
  if (!template.includes("{n}")) throw new PdfProcessingError("The format must include {n} (the page number).");
  const info = await getPdfInfo(file);
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await loadSource(file);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const { r, g, b } = hexToRgb(opts.colorHex);
  const margin = 36;
  const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 1;

  for (let i = 0; i < info.pageCount; i++) {
    const page = doc.getPage(i);
    const { width, height } = page.getSize();
    const label = formatPageNumber(template, startAt + i, info.pageCount);
    const tw = font.widthOfTextAtSize(label, opts.fontSize);
    const centre = anchorCenter(opts.anchor, width, height, tw, opts.fontSize, margin);
    page.drawText(label, { x: centre.x - tw / 2, y: centre.y - opts.fontSize / 2, size: opts.fontSize, font, color: rgb(r, g, b) });
  }
  const bytes = await saveVerified(doc, info.pageCount, "numbered PDF");
  return toOutput(bytes, `${sanitizeStem(file.name)}-numbered.pdf`, info.pageCount);
}

export interface PdfPageInfo {
  index: number; // 0-based
  width: number;
  height: number;
  rotation: number; // degrees clockwise
}

/** Per-page sizes/rotations for the editor's page list. */
export async function listPdfPages(file: File): Promise<PdfPageInfo[]> {
  await getPdfInfo(file);
  const doc = await loadSource(file);
  return doc.getPages().map((p, i) => {
    const { width, height } = p.getSize();
    return { index: i, width: Math.round(width), height: Math.round(height), rotation: p.getRotation().angle };
  });
}

export interface PdfDocMetadata {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string[];
  creator?: string;
  producer?: string;
  creationDate?: string; // ISO string
  modificationDate?: string; // ISO string
}

export interface PdfMetadataSnapshot {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDate: string | null;
  modificationDate: string | null;
  pageCount: number;
}

export async function readPdfMetadata(file: File): Promise<PdfMetadataSnapshot> {
  const info = await getPdfInfo(file);
  const doc = await loadSource(file);
  return {
    title: doc.getTitle() ?? "",
    author: doc.getAuthor() ?? "",
    subject: doc.getSubject() ?? "",
    keywords: doc.getKeywords() ?? "",
    creator: doc.getCreator() ?? "",
    producer: doc.getProducer() ?? "",
    creationDate: doc.getCreationDate()?.toISOString() ?? null,
    modificationDate: doc.getModificationDate()?.toISOString() ?? null,
    pageCount: info.pageCount,
  };
}

/** Apply only the fields present in `meta` (empty string clears a text field). */
export async function applyPdfMetadata(file: File, meta: PdfDocMetadata): Promise<PdfOutput> {
  const info = await getPdfInfo(file);
  const doc = await loadSource(file);
  if (meta.title !== undefined) doc.setTitle(meta.title.slice(0, 500));
  if (meta.author !== undefined) doc.setAuthor(meta.author.slice(0, 500));
  if (meta.subject !== undefined) doc.setSubject(meta.subject.slice(0, 1000));
  if (meta.keywords !== undefined) doc.setKeywords(meta.keywords.map((k) => k.slice(0, 100)).slice(0, 50));
  if (meta.creator !== undefined) doc.setCreator(meta.creator.slice(0, 500));
  if (meta.producer !== undefined) doc.setProducer(meta.producer.slice(0, 500));
  if (meta.creationDate) {
    const d = new Date(meta.creationDate);
    if (!Number.isNaN(d.getTime())) doc.setCreationDate(d);
  }
  if (meta.modificationDate) {
    const d = new Date(meta.modificationDate);
    if (!Number.isNaN(d.getTime())) doc.setModificationDate(d);
  }
  const bytes = await saveVerified(doc, info.pageCount, "document");
  return toOutput(bytes, `${sanitizeStem(file.name)}-metadata.pdf`, info.pageCount);
}
