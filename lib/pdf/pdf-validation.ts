import type { PdfInfo } from "./types";
import { PdfProcessingError, friendlyPdfError } from "./types";

export const MAX_PDF_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB per file
export const MAX_PAGES_PER_FILE = 2000;
export const MAX_MERGE_PAGES = 2000;

/** The PDF spec allows the header within the first 1024 bytes. */
export async function hasPdfHeader(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const needle = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
  outer: for (let i = 0; i + needle.length <= head.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (head[i + j] !== needle[j]) continue outer;
    }
    return true;
  }
  return false;
}

export type PdfValidationResult =
  | { ok: true }
  | { ok: false; error: string };

async function loadDocument(bytes: ArrayBuffer | Uint8Array) {
  const { PDFDocument } = await import("pdf-lib");
  return PDFDocument.load(bytes, { ignoreEncryption: false });
}

/** Header → size → real parse (page count, encryption, page cap). */
export async function validatePdfFile(file: File): Promise<PdfValidationResult> {
  if (file.size === 0)
    return { ok: false, error: `\u201C${file.name}\u201D is empty.` };
  if (file.size > MAX_PDF_SIZE_BYTES)
    return {
      ok: false,
      error: `\u201C${file.name}\u201D is ${(file.size / 1024 / 1024).toFixed(1)} MB \u2014 the limit is 50 MB per PDF.`,
    };
  if (!(await hasPdfHeader(file)))
    return {
      ok: false,
      error: `\u201C${file.name}\u201D isn\u2019t a PDF \u2014 the file header doesn\u2019t match. Rename-proof validation: we check content, not extensions.`,
    };
  try {
    const doc = await loadDocument(await file.arrayBuffer());
    if (doc.isEncrypted)
      return {
        ok: false,
        error: `\u201C${file.name}\u201D is password-protected. Remove the password first, then try again.`,
      };
    const count = doc.getPageCount();
    if (count < 1)
      return { ok: false, error: `\u201C${file.name}\u201D has no pages.` };
    if (count > MAX_PAGES_PER_FILE)
      return {
        ok: false,
        error: `\u201C${file.name}\u201D has ${count} pages \u2014 the browser limit is ${MAX_PAGES_PER_FILE} pages per file.`,
      };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: friendlyPdfError(err, file.name) };
  }
}

/** Validate + read metadata (page count, first-page size). */
export async function getPdfInfo(file: File): Promise<PdfInfo> {
  const check = await validatePdfFile(file);
  if (!check.ok) throw new PdfProcessingError(check.error);
  try {
    const doc = await loadDocument(await file.arrayBuffer());
    const first = doc.getPage(0);
    const { width, height } = first.getSize();
    return {
      file,
      pageCount: doc.getPageCount(),
      size: file.size,
      firstPageWidth: width,
      firstPageHeight: height,
    };
  } catch (err) {
    if (err instanceof PdfProcessingError) throw err;
    throw new PdfProcessingError(friendlyPdfError(err, file.name));
  }
}
