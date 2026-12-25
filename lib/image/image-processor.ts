import type { DecodedImage, OutputFormat, ProcessedImage } from "./types";
import { decodeImage } from "./image-loader";
import {
  canvasToVerifiedBlob,
  FORMAT_EXTENSION,
  buildOutputFilename,
} from "./image-download";
import { validateOutputDimensions } from "./image-validation";

export interface ProcessRequest {
  format: OutputFormat;
  quality?: number; // 0..1, jpeg/webp only
  width: number;
  height: number;
  /** Fill before drawing; defaults to white for jpeg, transparent otherwise. */
  background?: string | null;
  suffix: string;
}

/** Core engine: decode → draw (scaled) → encode → verify → named result.
 *  Runs entirely in the browser; the source file is never uploaded. */
export async function processImage(
  file: File,
  req: ProcessRequest
): Promise<Omit<ProcessedImage, "blob" | "url"> & { blob: Blob }> {
  const dimError = validateOutputDimensions(req.width, req.height);
  if (dimError) throw new Error(dimError);

  // Let the processing UI paint before the (potentially heavy) draw.
  await new Promise((r) => setTimeout(r, 30));

  let decoded: DecodedImage;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new Error("That image couldn\u2019t be decoded. It may be corrupt, or this browser doesn\u2019t support its format.");
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(req.width);
    canvas.height = Math.round(req.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas isn\u2019t available in this browser.");

    const background =
      req.background !== undefined
        ? req.background
        : req.format === "jpeg"
          ? "#ffffff"
          : null;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);

    const quality =
      req.format === "png" ? undefined : clampQuality(req.quality);
    const blob = await canvasToVerifiedBlob(canvas, req.format, quality);
    const extension = FORMAT_EXTENSION[req.format];

    return {
      blob,
      mime: blob.type,
      format: req.format,
      extension,
      width: canvas.width,
      height: canvas.height,
      size: blob.size,
      filename: buildOutputFilename(file.name, req.suffix, extension),
    };
  } finally {
    decoded.close();
  }
}

export function clampQuality(q?: number): number {
  if (q === undefined || Number.isNaN(q)) return 0.92;
  return Math.min(1, Math.max(0.05, q));
}

/** Percentage size change (negative = smaller). */
export function sizeChangePercent(original: number, output: number): number {
  if (!original) return 0;
  return Math.round((1 - output / original) * 100);
}

/** Dimensions after fitting inside a max box, preserving aspect ratio. */
export function fitWithin(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number
): { width: number; height: number } {
  const scale = Math.min(maxW / srcW, maxH / srcH);
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
  };
}
