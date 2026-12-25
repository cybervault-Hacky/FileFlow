/**
 * Image watermark masking for images the user owns or is authorized
 * to edit. This is traditional pixel manipulation only — blur, solid
 * fill, replacement overlay, cropping. It does NOT reconstruct the
 * pixels underneath a mark (no inpainting/generative fill), and the
 * UI says so plainly. Removing third-party/platform/AI-provenance
 * marks is out of scope and the UI copy prohibits it.
 */
import { decodeImage } from "./image-loader";
import { canvasToVerifiedBlob, buildOutputFilename } from "./image-download";
import { validateOutputDimensions } from "./image-validation";
import type { OutputFormat, ProcessedImage } from "./types";

export interface MaskRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type MaskMode = "blur" | "solid" | "overlay" | "crop-keep" | "band-excise";

/** Clamp a mask rectangle inside the image (source pixels). */
export function clampMaskRect(rect: MaskRect, imgW: number, imgH: number): MaskRect {
  const w = Math.max(1, Math.min(Math.floor(rect.w), imgW));
  const h = Math.max(1, Math.min(Math.floor(rect.h), imgH));
  const x = Math.max(0, Math.min(Math.floor(rect.x), imgW - w));
  const y = Math.max(0, Math.min(Math.floor(rect.y), imgH - h));
  return { x, y, w, h };
}

/**
 * Output size for band excision (removing a full-width or full-height
 * band and stitching the remainder). Returns null when the rectangle
 * does not span the whole width/height — a mid-image hole cannot be
 * honestly "stitched" in 2D, so the UI offers blur/solid there instead.
 */
export function bandExciseSize(imgW: number, imgH: number, rect: MaskRect): { w: number; h: number } | null {
  const r = clampMaskRect(rect, imgW, imgH);
  if (r.x === 0 && r.w >= imgW && r.h >= imgH) return null;
  if (r.x === 0 && r.w >= imgW) return { w: imgW, h: imgH - r.h };
  if (r.y === 0 && r.h >= imgH) return { w: imgW - r.w, h: imgH };
  return null;
}

export interface MaskOptions {
  mode: MaskMode;
  /** Blur radius in source pixels (blur mode). */
  blurPx: number;
  /** Fill colour for solid mode (CSS colour). */
  color: string;
  /** Replacement image (overlay mode). */
  overlayFile: File | null;
  format: OutputFormat;
  quality: number; // 0..1
}

export interface MaskResult extends ProcessedImage {
  /** True when the soft-mask fallback (downscale blur) replaced ctx.filter blur. */
  usedFallbackBlur: boolean;
}

function supportsCtxFilter(ctx: CanvasRenderingContext2D): boolean {
  try {
    ctx.filter = "blur(2px)";
    return ctx.filter.includes("blur");
  } catch {
    return false;
  }
}

export function drawBlurredRegion(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  imgW: number,
  imgH: number,
  rect: MaskRect,
  blurPx: number,
  fallback: boolean
): void {
  const margin = Math.ceil(blurPx * 2);
  const sx = Math.max(0, rect.x - margin);
  const sy = Math.max(0, rect.y - margin);
  const ex = Math.min(imgW, rect.x + rect.w + margin);
  const ey = Math.min(imgH, rect.y + rect.h + margin);
  const sw = ex - sx;
  const sh = ey - sy;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  if (!fallback) {
    ctx.filter = `blur(${blurPx}px)`;
    ctx.drawImage(source, sx, sy, sw, sh, sx, sy, sw, sh);
  } else {
    // Fallback softening: sample the expanded region down then back up
    // (Safari versions without ctx.filter). Still a genuine blur-like
    // concealment — never a reconstruction.
    const tmp = document.createElement("canvas");
    const scale = Math.max(2, Math.round(blurPx * 2));
    tmp.width = Math.max(1, Math.floor(sw / scale));
    tmp.height = Math.max(1, Math.floor(sh / scale));
    const tctx = tmp.getContext("2d");
    if (tctx) {
      tctx.imageSmoothingEnabled = true;
      tctx.drawImage(source, sx, sy, sw, sh, 0, 0, tmp.width, tmp.height);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(tmp, 0, 0, tmp.width, tmp.height, sx, sy, sw, sh);
    }
  }
  ctx.restore();
}

/**
 * Apply one or more mask rectangles. `crop-keep` and `band-excise`
 * require exactly one rectangle (they change the output geometry);
 * blur/solid/overlay accept many.
 */
export async function applyImageMask(file: File, rects: MaskRect[], opts: MaskOptions): Promise<MaskResult> {
  if (!rects.length) throw new Error("Select a region on the image first.");
  if ((opts.mode === "crop-keep" || opts.mode === "band-excise") && rects.length !== 1) {
    throw new Error("Crop and band-excise modes work with a single region.");
  }
  if (opts.mode === "overlay" && !opts.overlayFile) throw new Error("Choose a replacement overlay image first.");

  await new Promise((r) => setTimeout(r, 30));
  let decoded: Awaited<ReturnType<typeof decodeImage>>;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new Error("That image couldn’t be decoded. It may be corrupt, or this browser doesn’t support its format.");
  }

  try {
    const W = decoded.width;
    const H = decoded.height;
    const clamped = rects.map((r) => clampMaskRect(r, W, H));
    const first = clamped[0];

    let outW = W;
    let outH = H;
    if (opts.mode === "crop-keep") {
      outW = first.w;
      outH = first.h;
    } else if (opts.mode === "band-excise") {
      const size = bandExciseSize(W, H, first);
      if (!size) throw new Error("Band excise needs the region to span the full width or the full height of the image. For a local mark, use blur, solid mask, or overlay.");
      outW = size.w;
      outH = size.h;
    }
    const dimError = validateOutputDimensions(outW, outH);
    if (dimError) throw new Error(dimError);

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas isn’t available in this browser.");
    const canFilter = supportsCtxFilter(ctx);
    const fallbackBlur = opts.mode === "blur" && !canFilter;

    // Base image source canvas (native pixels) for region operations.
    const base = document.createElement("canvas");
    base.width = W;
    base.height = H;
    const bctx = base.getContext("2d");
    if (!bctx) throw new Error("Canvas isn’t available in this browser.");
    bctx.drawImage(decoded.source, 0, 0);

    if (opts.mode === "crop-keep") {
      ctx.drawImage(base, first.x, first.y, first.w, first.h, 0, 0, first.w, first.h);
    } else if (opts.mode === "band-excise") {
      if (first.x === 0 && first.w >= W) {
        ctx.drawImage(base, 0, 0, W, first.y, 0, 0, W, first.y);
        ctx.drawImage(base, 0, first.y + first.h, W, H - (first.y + first.h), 0, first.y, W, H - (first.y + first.h));
      } else {
        ctx.drawImage(base, 0, 0, first.x, H, 0, 0, first.x, H);
        ctx.drawImage(base, first.x + first.w, 0, W - (first.x + first.w), H, first.x, 0, W - (first.x + first.w), H);
      }
    } else {
      ctx.drawImage(base, 0, 0);
      let overlaySource: CanvasImageSource | null = null;
      if (opts.mode === "overlay" && opts.overlayFile) {
        const od = await decodeImage(opts.overlayFile);
        try {
          const oc = document.createElement("canvas");
          oc.width = od.width;
          oc.height = od.height;
          const octx = oc.getContext("2d");
          if (octx) {
            octx.drawImage(od.source, 0, 0);
            overlaySource = oc;
          }
        } finally {
          od.close();
        }
      }
      for (const r of clamped) {
        if (opts.mode === "blur") {
          drawBlurredRegion(ctx, base, W, H, r, Math.max(1, Math.round(opts.blurPx)), fallbackBlur);
        } else if (opts.mode === "solid") {
          ctx.fillStyle = opts.color;
          ctx.fillRect(r.x, r.y, r.w, r.h);
        } else if (opts.mode === "overlay" && overlaySource) {
          ctx.drawImage(overlaySource, r.x, r.y, r.w, r.h);
        }
      }
    }

    const quality = opts.format === "png" ? undefined : Math.min(1, Math.max(0.01, opts.quality));
    const blob = await canvasToVerifiedBlob(canvas, opts.format, quality);
    const extension = opts.format === "jpeg" ? "jpg" : opts.format;
    return {
      blob,
      url: URL.createObjectURL(blob),
      mime: blob.type,
      format: opts.format,
      extension,
      width: outW,
      height: outH,
      size: blob.size,
      filename: buildOutputFilename(file.name, "masked", extension),
      usedFallbackBlur: fallbackBlur,
    };
  } finally {
    decoded.close();
  }
}
