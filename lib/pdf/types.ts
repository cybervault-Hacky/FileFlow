export interface PdfInfo {
  file: File;
  pageCount: number;
  size: number;
  /** Size of page 1 in PDF points. */
  firstPageWidth: number;
  firstPageHeight: number;
}

export interface PdfEntry extends PdfInfo {
  id: string;
  name: string;
}

export interface PdfOutput {
  blob: Blob;
  filename: string;
  size: number;
  pageCount: number;
}

export interface PdfResult extends PdfOutput {
  url: string;
}

export class PdfProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfProcessingError";
  }
}

/** Map low-level pdf-lib failures to friendly, honest messages. */
export function friendlyPdfError(err: unknown, name?: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const who = name ? `\u201C${name}\u201D` : "That PDF";
  if (/encrypt|password|decrypt/i.test(raw))
    return `${who} is password-protected. FileFlow can\u2019t read encrypted PDFs \u2014 remove the password first, then try again.`;
  if (/InvalidPDF|ParseException|Failed to parse|No XRef|missing|Unexpected/i.test(raw))
    return `${who} couldn\u2019t be read \u2014 it may be corrupt or incomplete.`;
  if (err instanceof PdfProcessingError) return raw;
  return `${who} couldn\u2019t be read \u2014 it may be corrupt, incomplete, or use features this browser can\u2019t parse.`;
}
