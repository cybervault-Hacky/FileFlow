import type { PdfOutput } from "./types";
import { PdfProcessingError, friendlyPdfError } from "./types";
import { getPdfInfo } from "./pdf-validation";
import { buildExtractFilename, buildPageFilename } from "./pdf-download";

/** Extract the given 1-based pages (in requested order) into one PDF.
 *  The output is re-opened and verified before success is reported. */
export async function extractPages(
  file: File,
  pages: number[],
  ranges: [number, number][]
): Promise<PdfOutput> {
  if (!pages.length) throw new PdfProcessingError("Select at least one page to extract.");
  const info = await getPdfInfo(file);
  for (const p of pages) {
    if (p < 1 || p > info.pageCount)
      throw new PdfProcessingError(
        `Page ${p} doesn\u2019t exist \u2014 this document has ${info.pageCount} pages.`
      );
  }

  const { PDFDocument } = await import("pdf-lib");
  let src;
  try {
    src = await PDFDocument.load(await file.arrayBuffer());
  } catch (err) {
    throw new PdfProcessingError(friendlyPdfError(err, file.name));
  }
  const out = await PDFDocument.create();
  const copied = await out.copyPages(
    src,
    pages.map((p) => p - 1)
  );
  copied.forEach((p) => out.addPage(p));
  const bytes = await out.save({ useObjectStreams: true });

  const check = await PDFDocument.load(bytes);
  if (check.getPageCount() !== pages.length)
    throw new PdfProcessingError("The extracted file didn\u2019t verify \u2014 nothing was downloaded.");

  return {
    blob: new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }),
    filename: buildExtractFilename(file.name, ranges),
    size: bytes.byteLength,
    pageCount: pages.length,
  };
}

/** One single-page PDF per requested page (requested order preserved). */
export async function extractSeparatePdfs(
  file: File,
  pages: number[]
): Promise<PdfOutput[]> {
  if (!pages.length) throw new PdfProcessingError("Select at least one page to extract.");
  const info = await getPdfInfo(file);
  for (const p of pages) {
    if (p < 1 || p > info.pageCount)
      throw new PdfProcessingError(
        `Page ${p} doesn\u2019t exist \u2014 this document has ${info.pageCount} pages.`
      );
  }

  const { PDFDocument } = await import("pdf-lib");
  let src;
  try {
    src = await PDFDocument.load(await file.arrayBuffer());
  } catch (err) {
    throw new PdfProcessingError(friendlyPdfError(err, file.name));
  }

  const results: PdfOutput[] = [];
  for (const page of pages) {
    const out = await PDFDocument.create();
    const [copied] = await out.copyPages(src, [page - 1]);
    out.addPage(copied);
    const bytes = await out.save({ useObjectStreams: true });
    const check = await PDFDocument.load(bytes);
    if (check.getPageCount() !== 1)
      throw new PdfProcessingError(`Page ${page} didn\u2019t verify \u2014 nothing was downloaded.`);
    results.push({
      blob: new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }),
      filename: buildPageFilename(file.name, page),
      size: bytes.byteLength,
      pageCount: 1,
    });
  }
  return results;
}
