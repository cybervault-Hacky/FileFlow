import { processImage } from "./image-processor";
import type { OutputFormat } from "./types";

/** Re-encode at native dimensions with a quality setting.
 *  PNG stays lossless — `quality` is ignored for PNG by the encoder. */
export async function compressImage(
  file: File,
  opts: {
    format: OutputFormat;
    quality: number; // 0..1
    natural: { width: number; height: number };
  }
) {
  return processImage(file, {
    format: opts.format,
    quality: opts.quality,
    width: opts.natural.width,
    height: opts.natural.height,
    suffix: "compressed",
  });
}

export const QUALITY_PRESETS = [
  { label: "High quality", value: 90 },
  { label: "Balanced", value: 75 },
  { label: "Smaller size", value: 55 },
] as const;
