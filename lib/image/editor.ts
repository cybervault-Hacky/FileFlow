/**
 * Advanced image editor engine: crop → rotate/flip → resize, drawn on
 * canvas in the browser. Pure geometry helpers are node-testable; the
 * canvas application mirrors `processImage` (decode → draw → encode →
 * verify) so output guarantees (dimension caps, verified blobs) match
 * the existing converter/compressor/resizer exactly.
 */
import { decodeImage } from "./image-loader";
import { canvasToVerifiedBlob, FORMAT_EXTENSION, buildOutputFilename } from "./image-download";
import { validateOutputDimensions } from "./image-validation";
import type { OutputFormat, ProcessedImage } from "./types";

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EditorOps {
  /** 0–3 clockwise quarter turns applied after cropping. */
  rotateSteps: 0 | 1 | 2 | 3;
  flipH: boolean;
  flipV: boolean;
  /** Source-pixel crop rectangle, or null for the full image. */
  crop: CropRect | null;
  /** Explicit output size; either may be null to keep the edited size. */
  outW: number | null;
  outH: number | null;
  /** Fill colour (CSS colour); null = transparent (white default for JPEG). */
  background: string | null;
  format: OutputFormat;
  /** 0..1, JPEG/WebP only. */
  quality: number;
}

export const DEFAULT_EDITOR_OPS: EditorOps = {
  rotateSteps: 0,
  flipH: false,
  flipV: false,
  crop: null,
  outW: null,
  outH: null,
  background: null,
  format: "png",
  quality: 0.85,
};

/** Clamp a crop rectangle inside the image; rejects degenerate sizes. */
export function clampCrop(crop: CropRect, imgW: number, imgH: number): CropRect {
  const w = Math.max(1, Math.min(Math.floor(crop.w), imgW));
  const h = Math.max(1, Math.min(Math.floor(crop.h), imgH));
  const x = Math.max(0, Math.min(Math.floor(crop.x), imgW - w));
  const y = Math.max(0, Math.min(Math.floor(crop.y), imgH - h));
  return { x, y, w, h };
}

/** Dimensions after crop+rotate (before any explicit resize). */
export function editedSize(srcW: number, srcH: number, ops: Pick<EditorOps, "crop" | "rotateSteps">): { w: number; h: number } {
  const c = ops.crop ? clampCrop(ops.crop, srcW, srcH) : { w: srcW, h: srcH };
  return ops.rotateSteps % 2 === 1 ? { w: c.h, h: c.w } : { w: c.w, h: c.h };
}

/** Final canvas size for an export (explicit resize wins when both set). */
export function editorOutputSize(srcW: number, srcH: number, ops: EditorOps): { w: number; h: number } {
  if (ops.outW && ops.outH && ops.outW > 0 && ops.outH > 0) {
    return { w: Math.floor(ops.outW), h: Math.floor(ops.outH) };
  }
  return editedSize(srcW, srcH, ops);
}

/** Scale size keeping ratio (used by the aspect-lock size fields). */
export function fitSizeWithin(w: number, h: number, maxW: number, maxH: number): { w: number; h: number } {
  const scale = Math.min(maxW / w, maxH / h, 1);
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

export function nextRotation(current: number, delta: 1 | -1): 0 | 1 | 2 | 3 {
  return (((current + delta) % 4) + 4) % 4 as 0 | 1 | 2 | 3;
}

/**
 * Apply editor operations and encode a verified output blob.
 * Drawing: crop region → offscreen canvas, then rotate/flip around the
 * centre, then scale to the final size over the background fill.
 */
export async function applyEditorOps(file: File, ops: EditorOps): Promise<ProcessedImage> {
  await new Promise((r) => setTimeout(r, 30)); // let the processing UI paint
  let decoded: Awaited<ReturnType<typeof decodeImage>>;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new Error("That image couldn’t be decoded. It may be corrupt, or this browser doesn’t support its format.");
  }
  try {
    const srcW = decoded.width;
    const srcH = decoded.height;
    const crop = ops.crop ? clampCrop(ops.crop, srcW, srcH) : { x: 0, y: 0, w: srcW, h: srcH };
    const rotated = editedSize(srcW, srcH, ops);
    const out = editorOutputSize(srcW, srcH, ops);
    const dimError = validateOutputDimensions(out.w, out.h);
    if (dimError) throw new Error(dimError);

    // 1) Crop to an offscreen canvas at native resolution.
    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = crop.w;
    cropCanvas.height = crop.h;
    const cctx = cropCanvas.getContext("2d");
    if (!cctx) throw new Error("Canvas isn’t available in this browser.");
    cctx.drawImage(decoded.source, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);

    // 2) Rotate/flip around the centre onto the rotated-size canvas.
    const rotCanvas = document.createElement("canvas");
    rotCanvas.width = rotated.w;
    rotCanvas.height = rotated.h;
    const rctx = rotCanvas.getContext("2d");
    if (!rctx) throw new Error("Canvas isn’t available in this browser.");
    rctx.translate(rotated.w / 2, rotated.h / 2);
    rctx.rotate((ops.rotateSteps * Math.PI) / 2);
    rctx.scale(ops.flipH ? -1 : 1, ops.flipV ? -1 : 1);
    rctx.drawImage(cropCanvas, -crop.w / 2, -crop.h / 2);

    // 3) Final canvas: background fill, then scale-draw.
    const canvas = document.createElement("canvas");
    canvas.width = out.w;
    canvas.height = out.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas isn’t available in this browser.");
    const background = ops.background !== null ? ops.background : ops.format === "jpeg" ? "#ffffff" : null;
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(rotCanvas, 0, 0, out.w, out.h);

    const quality = ops.format === "png" ? undefined : Math.min(1, Math.max(0.01, ops.quality));
    const blob = await canvasToVerifiedBlob(canvas, ops.format, quality);
    const extension = FORMAT_EXTENSION[ops.format];
    return {
      blob,
      url: URL.createObjectURL(blob),
      mime: blob.type,
      format: ops.format,
      extension,
      width: out.w,
      height: out.h,
      size: blob.size,
      filename: buildOutputFilename(file.name, "edited", extension),
    };
  } finally {
    decoded.close();
  }
}
