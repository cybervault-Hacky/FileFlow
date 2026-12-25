/**
 * Traditional OCR (Tesseract.js, LSTM engine) + PDF page rasterization
 * (PDF.js). No AI services and no file uploads: the engines run in a
 * Web Worker in the user's browser and the English language data is
 * served same-origin from /ocr.
 *
 * The heavy modules are imported lazily inside the async functions so
 * they never enter the initial bundle (and never load during tests).
 */
import { decodeImage } from "../image/image-loader";

export const OCR_LIMITS = {
  maxImageBytes: 25 * 1024 * 1024,
  maxPdfBytes: 50 * 1024 * 1024,
  maxPdfPages: 200,
  maxRasterPixels: 16_000_000,
  maxRasterDimension: 4200,
} as const;

export type OcrPdfMode = "all" | "scanned-only";
export type OcrPsm = "3" | "4" | "6" | "11";

export interface OcrOptions {
  pdfMode: OcrPdfMode;
  /** Tesseract page-segmentation mode (string form). */
  psm: OcrPsm;
  /** PDF raster scale (1.5–3). */
  scale: number;
}

export const DEFAULT_OCR_OPTIONS: OcrOptions = { pdfMode: "scanned-only", psm: "3", scale: 2 };

export interface PreparedOcrPage {
  page: number;
  blob: Blob | null;
  embeddedText: string;
  hasEmbeddedText: boolean;
}

export interface OcrPageResult {
  page: number;
  text: string;
  confidence: number | null;
  source: "ocr" | "embedded" | "blank";
}

export interface OcrProgressEvent {
  phase: "rasterize" | "engine" | "page";
  page: number;
  total: number;
  /** 0..1 within the current page/phase. */
  progress: number;
  status: string;
}

export function ocrFileKind(file: File): "pdf" | "image" | null {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return "pdf";
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif|tiff?)$/i.test(file.name)) return "image";
  return null;
}

export function validateOcrFile(file: File): string | null {
  const kind = ocrFileKind(file);
  if (!kind) return "Choose a PDF or an image (JPG, PNG, WEBP, GIF, BMP, AVIF or TIFF).";
  if (file.size === 0) return `“${file.name}” is empty.`;
  if (kind === "pdf" && file.size > OCR_LIMITS.maxPdfBytes) {
    return `“${file.name}” is over the 50 MB PDF limit.`;
  }
  if (kind === "image" && file.size > OCR_LIMITS.maxImageBytes) {
    return `“${file.name}” is over the 25 MB image limit.`;
  }
  return null;
}

export function cleanOcrText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function formatOcrPages(pages: OcrPageResult[]): string {
  return pages
    .map((p) => `--- Page ${p.page} ---\n${p.text.trim() || "(no readable text found on this page)"}`)
    .join("\n\n");
}

export function summarizeOcrPages(pages: OcrPageResult[]) {
  const ocr = pages.filter((p) => p.source === "ocr");
  const confidences = ocr
    .map((p) => p.confidence)
    .filter((c): c is number => typeof c === "number" && Number.isFinite(c));
  const words = pages.reduce((n, p) => n + (p.text.trim() ? p.text.trim().split(/\s+/).length : 0), 0);
  return {
    pages: pages.length,
    ocrPages: ocr.length,
    embeddedPages: pages.filter((p) => p.source === "embedded").length,
    blankPages: pages.filter((p) => p.source === "blank").length,
    words,
    avgConfidence: confidences.length
      ? Math.round(confidences.reduce((a, b) => a + b, 0) / confidences.length)
      : null,
  };
}

export function buildOcrTextFilename(originalName: string): string {
  const base = originalName
    .replace(/\.[^.]+$/, "")
    .trim()
    .replace(/[^\w-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `${base || "document"}-ocr.txt`;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The browser couldn’t rasterize that page/image."));
    }, "image/png");
  });
}

/**
 * Decode an image in-browser and rasterize to a white-backed PNG sized
 * for reliable OCR (longest side aimed at ~2400px). This also normalizes
 * formats/browsers that Tesseract’s own loader can't digest directly.
 */
export async function rasterizeImageForOcr(file: File): Promise<Blob> {
  let decoded: Awaited<ReturnType<typeof decodeImage>>;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new Error("That image couldn’t be decoded by this browser, so it can’t be OCR’d here.");
  }
  try {
    const longest = Math.max(decoded.width, decoded.height);
    const factor = Math.min(3, Math.max(0.25, 2400 / Math.max(1, longest)));
    const width = Math.max(1, Math.round(decoded.width * factor));
    const height = Math.max(1, Math.round(decoded.height * factor));
    if (width * height > OCR_LIMITS.maxRasterPixels) {
      throw new Error("That image rasterizes beyond the browser OCR safety limit — downscale it first.");
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas isn’t available in this browser.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, 0, 0, width, height);
    return await canvasToBlob(canvas);
  } finally {
    decoded.close();
  }
}

// --------------------------------------------------------------- PDF pages

interface PdfJsTextItem { str?: string }
interface PdfJsViewport { width: number; height: number }
interface PdfJsPage {
  getViewport: (params: { scale: number }) => PdfJsViewport;
  render: (params: { canvasContext: CanvasRenderingContext2D; viewport: PdfJsViewport }) => { promise: Promise<void> };
  getTextContent: () => Promise<{ items: PdfJsTextItem[] }>;
}
interface PdfJsDocument {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPage>;
  destroy: () => void;
}
interface PdfJsModule {
  getDocument: (params: { data: Uint8Array }) => { promise: Promise<PdfJsDocument> };
  GlobalWorkerOptions: { workerSrc: string };
}

/** Rasterize PDF pages to PNG blobs and read any embedded text layer. */
export async function preparePdfPages(
  file: File,
  opts: Pick<OcrOptions, "scale">,
  onProgress?: (event: OcrProgressEvent) => void,
  signal?: AbortSignal
): Promise<PreparedOcrPage[]> {
  const pdfjs = (await import("pdfjs-dist")) as unknown as PdfJsModule;
  const assets = await import("./assets");
  pdfjs.GlobalWorkerOptions.workerSrc = assets.PDFJS_WORKER_URL;

  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  try {
    if (doc.numPages < 1) throw new Error("This PDF has no pages.");
    if (doc.numPages > OCR_LIMITS.maxPdfPages) {
      throw new Error(
        `This PDF has ${doc.numPages} pages — OCR here is capped at ${OCR_LIMITS.maxPdfPages} pages per run. Split it first.`
      );
    }
    const pages: PreparedOcrPage[] = [];
    for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
      if (signal?.aborted) {
        const err = new Error("OCR cancelled.");
        err.name = "AbortError";
        throw err;
      }
      const page = await doc.getPage(pageNo);
      let embeddedText = "";
      try {
        const content = await page.getTextContent();
        embeddedText = cleanOcrText(
          content.items.map((item) => item.str ?? "").filter(Boolean).join(" ")
        );
      } catch {
        embeddedText = "";
      }
      const hasEmbeddedText = embeddedText.length >= 40;

      const baseViewport = page.getViewport({ scale: 1 });
      let scale = Math.min(3, Math.max(0.5, opts.scale || 2));
      const scaledW = baseViewport.width * scale;
      const scaledH = baseViewport.height * scale;
      const dimFactor = Math.max(scaledW / OCR_LIMITS.maxRasterDimension, scaledH / OCR_LIMITS.maxRasterDimension, 1);
      const pixelFactor = Math.max((scaledW * scaledH) / OCR_LIMITS.maxRasterPixels, 1);
      scale /= Math.max(dimFactor, pixelFactor);

      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas isn’t available in this browser.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      const blob = await canvasToBlob(canvas);
      pages.push({ page: pageNo, blob, embeddedText, hasEmbeddedText });
      onProgress?.({ phase: "rasterize", page: pageNo, total: doc.numPages, progress: pageNo / doc.numPages, status: `Rasterized page ${pageNo} of ${doc.numPages}` });
    }
    return pages;
  } finally {
    doc.destroy();
  }
}

// ------------------------------------------------------------------- OCR run

interface TessWorker {
  setParameters: (params: Record<string, string>) => Promise<unknown>;
  recognize: (
    image: Blob,
    options?: Record<string, unknown>,
    output?: Record<string, boolean>
  ) => Promise<{ data: { text: string; confidence: number } }>;
  terminate: () => Promise<unknown>;
}
interface TessModule {
  createWorker: (
    langs: string,
    oem: number,
    options: Record<string, unknown>
  ) => Promise<TessWorker>;
}

export async function recognizePreparedPages(
  pages: PreparedOcrPage[],
  opts: OcrOptions,
  onProgress?: (event: OcrProgressEvent) => void,
  signal?: AbortSignal
): Promise<OcrPageResult[]> {
  if (signal?.aborted) {
    const err = new Error("OCR cancelled.");
    err.name = "AbortError";
    throw err;
  }
  const tess = (await import("tesseract.js")) as unknown as TessModule;
  const assets = await import("./assets");

  let worker: TessWorker | null = null;
  const onAbort = () => {
    void worker?.terminate().catch(() => undefined);
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    worker = await tess.createWorker("eng", 1, {
      workerPath: assets.TESSERACT_WORKER_URL,
      corePath: assets.TESSERACT_CORE_URL,
      langPath: assets.ENG_LANG_PATH,
      gzip: true,
      logger: (message: { status: string; progress: number }) => {
        if (message.status === "recognizing text") {
          onProgress?.({
            phase: "page",
            page: 0,
            total: pages.length,
            progress: Math.min(1, Math.max(0, message.progress)),
            status: "Recognizing text…",
          });
        } else {
          onProgress?.({
            phase: "engine",
            page: 0,
            total: pages.length,
            progress: Math.min(1, Math.max(0, message.progress)),
            status: message.status,
          });
        }
      },
    });
    await worker.setParameters({ tessedit_pageseg_mode: opts.psm });

    const results: OcrPageResult[] = [];
    for (let i = 0; i < pages.length; i++) {
      if (signal?.aborted) {
        const err = new Error("OCR cancelled.");
        err.name = "AbortError";
        throw err;
      }
      const prepared = pages[i];
      if (opts.pdfMode === "scanned-only" && prepared.hasEmbeddedText) {
        results.push({ page: prepared.page, text: prepared.embeddedText, confidence: null, source: "embedded" });
        onProgress?.({ phase: "page", page: prepared.page, total: pages.length, progress: 1, status: `Page ${prepared.page} already has a text layer — kept as-is` });
        continue;
      }
      if (!prepared.blob) {
        results.push({ page: prepared.page, text: "", confidence: null, source: "blank" });
        continue;
      }
      const { data } = await worker.recognize(prepared.blob, {}, { text: true, blocks: false, hocr: false, tsv: false });
      results.push({
        page: prepared.page,
        text: cleanOcrText(data.text ?? ""),
        confidence: typeof data.confidence === "number" ? data.confidence : null,
        source: "ocr",
      });
      onProgress?.({ phase: "page", page: prepared.page, total: pages.length, progress: 1, status: `Page ${prepared.page} of ${pages.length} recognized` });
    }
    return results;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        /* already terminated (e.g. by cancel) */
      }
    }
  }
}

/** Convenience: rasterize (for PDFs/images) then recognize every page. */
export async function runOcr(
  file: File,
  opts: OcrOptions = DEFAULT_OCR_OPTIONS,
  onProgress?: (event: OcrProgressEvent) => void,
  signal?: AbortSignal
): Promise<OcrPageResult[]> {
  const kind = ocrFileKind(file);
  if (kind === "pdf") {
    const prepared = await preparePdfPages(file, opts, onProgress, signal);
    return recognizePreparedPages(prepared, opts, onProgress, signal);
  }
  if (kind === "image") {
    const blob = await rasterizeImageForOcr(file);
    return recognizePreparedPages(
      [{ page: 1, blob, embeddedText: "", hasEmbeddedText: false }],
      opts,
      onProgress,
      signal
    );
  }
  throw new Error("Choose a PDF or an image to OCR.");
}
