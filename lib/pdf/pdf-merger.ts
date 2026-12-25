import type { PdfOutput } from "./types";
import { PdfProcessingError, friendlyPdfError } from "./types";
import { MAX_MERGE_PAGES, getPdfInfo } from "./pdf-validation";
import { buildMergedFilename } from "./pdf-download";

/** Merge PDFs in the given order, preserving each document's internal
 *  page order, dimensions and orientation. Output is re-opened and its
 *  page count verified before success is reported. */
export async function mergePdfs(files: File[]): Promise<PdfOutput> {
  if (!files.length) throw new PdfProcessingError("Add at least one PDF to merge.");

  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();

  let total = 0;
  for (const file of files) {
    const info = await getPdfInfo(file); // validates + caps pages
    total += info.pageCount;
    if (total > MAX_MERGE_PAGES)
      throw new PdfProcessingError(
        `Together these documents have more than ${MAX_MERGE_PAGES} pages \u2014 merge them in smaller batches.`
      );
    let src;
    try {
      src = await PDFDocument.load(await file.arrayBuffer());
    } catch (err) {
      throw new PdfProcessingError(friendlyPdfError(err, file.name));
    }
    const copied = await out.copyPages(
      src,
      src.getPageIndices()
    );
    copied.forEach((p) => out.addPage(p));
  }

  const bytes = await out.save({ useObjectStreams: true });

  // Verify before claiming success: reopen and count.
  const check = await PDFDocument.load(bytes);
  if (check.getPageCount() !== total)
    throw new PdfProcessingError("The merged file didn\u2019t verify \u2014 nothing was downloaded.");

  return {
    blob: new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }),
    filename: buildMergedFilename(),
    size: bytes.byteLength,
    pageCount: total,
  };
}
