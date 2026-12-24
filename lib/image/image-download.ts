import type { OutputFormat } from "./types";

export const FORMAT_MIME: Record<OutputFormat, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export const FORMAT_EXTENSION: Record<OutputFormat, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
};

export function extensionForMime(mime: string): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "img";
}

/** "my photo (1).HEIC" → "my-photo-1-converted.jpg" style naming. */
export function buildOutputFilename(
  originalName: string,
  suffix: string,
  extension: string
): string {
  const base = originalName
    .replace(/\.[^.]+$/, "")
    .trim()
    .replace(/[^\w-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const stem = base || "image";
  return `${stem}-${suffix}.${extension}`;
}

/** Encode a canvas, then verify the browser really produced the format we
 *  asked for (some browsers silently fall back to PNG for WEBP). */
export function canvasToVerifiedBlob(
  canvas: HTMLCanvasElement,
  format: OutputFormat,
  quality?: number
): Promise<Blob> {
  const mime = FORMAT_MIME[format];
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("The browser couldn\u2019t encode that image."));
        return;
      }
      if (blob.type !== mime) {
        reject(
          new Error(
            `This browser can\u2019t encode ${format.toUpperCase()} \u2014 it only produced ${blob.type || "an unknown format"}. Try JPG or PNG.`
          )
        );
        return;
      }
      resolve(blob);
    }, mime, quality);
  });
}

/** Trigger a real download and release the object URL afterwards. */
export function downloadBlob(blob: Blob, filename: string, url?: string): void {
  const objectUrl = url ?? URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (!url) window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}
