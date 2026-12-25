/**
 * Engine asset locations for OCR. Imported lazily from `ocr.ts` so
 * node-side tests never pull browser bundling in.
 *
 * The Tesseract worker/core and the PDF.js worker are pinned CDN URLs
 * (exact npm versions in package.json): they download once, on first
 * OCR use, and are cached by the browser. Webpack cannot asset-emit
 * `.js`/`.mjs` engine files via `?url` (the Emscripten core references
 * `fs`; the PDF worker is an ES module), so pinned URLs are the
 * reliable route — and only code/data is fetched, never user files.
 *
 * English traineddata is served same-origin from /public/ocr so the
 * exact `eng.traineddata.gz` filename Tesseract.js requests exists.
 */
export const TESSERACT_WORKER_URL =
  "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js";
export const TESSERACT_CORE_URL =
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1";
export const PDFJS_WORKER_URL =
  "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs";
export const ENG_LANG_PATH = "/ocr";
