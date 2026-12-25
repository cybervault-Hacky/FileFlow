import { processImage } from "./image-processor";
import type { OutputFormat } from "./types";

/** Convert between JPG / PNG / WEBP at native dimensions.
 *  `sourceWidth/Height` are required because processing re-decodes the file. */
export async function convertImage(
  file: File,
  target: OutputFormat,
  natural: { width: number; height: number }
) {
  return processImage(file, {
    format: target,
    width: natural.width,
    height: natural.height,
    suffix: "converted",
  });
}
