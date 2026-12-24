import { processImage } from "./image-processor";
import type { OutputFormat } from "./types";

/** Resize to exact dimensions. Transparency is preserved for PNG/WEBP;
 *  JPEG output is composited on white. */
export async function resizeImage(
  file: File,
  opts: { width: number; height: number; format: OutputFormat }
) {
  return processImage(file, {
    format: opts.format,
    width: opts.width,
    height: opts.height,
    suffix: "resized",
  });
}

export const RESIZE_PRESETS = [
  { label: "256 \u00d7 256", width: 256, height: 256 },
  { label: "512 \u00d7 512", width: 512, height: 512 },
  { label: "1024 \u00d7 1024", width: 1024, height: 1024 },
  { label: "1920 \u00d7 1080", width: 1920, height: 1080 },
] as const;
