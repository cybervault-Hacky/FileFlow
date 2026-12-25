import type { ImageInfo } from "./types";
import { decodeImage } from "./image-loader";

/** Hard limits for in-browser processing (Phase 2). */
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB per image
export const MAX_INPUT_DIMENSION = 12000; // px, any side
export const MAX_INPUT_PIXELS = 60_000_000; // 60 MP decoded
export const MAX_OUTPUT_DIMENSION = 8192; // px, any side
export const MAX_OUTPUT_PIXELS = 50_000_000; // 50 MP encoded canvas

const JPEG = "image/jpeg";
const PNG = "image/png";
const WEBP = "image/webp";
const GIF = "image/gif";
const BMP = "image/bmp";
const AVIF = "image/avif";
const HEIC = "image/heic";

/** Detect the real image type from magic bytes — never trust the
 *  filename extension or the browser-supplied MIME type. */
export async function sniffImageMime(file: Blob): Promise<string | null> {
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const startsWith = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...head.subarray(from, to));

  if (startsWith(0xff, 0xd8, 0xff)) return JPEG;
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return PNG;
  if (ascii(0, 3) === "GIF") return GIF;
  if (ascii(0, 2) === "BM") return BMP;
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return WEBP;
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (["avif", "avis"].includes(brand)) return AVIF;
    if (["heic", "heix", "hevc", "heim", "heis", "hevm", "hevs", "mif1", "mif2", "msf1", "heif"].includes(brand))
      return HEIC;
  }
  return null;
}

export type ValidationResult =
  | { ok: true; mime: string }
  | { ok: false; error: string };

/** Full content validation: size → magic bytes → real decode.
 *  `decode: false` skips the decode test (used by tests/light paths). */
export async function validateImageFile(
  file: File,
  opts: { decode?: boolean } = { decode: true }
): Promise<ValidationResult> {
  if (file.size === 0) return { ok: false, error: "\u201C" + file.name + "\u201D is empty." };
  if (file.size > MAX_FILE_SIZE_BYTES)
    return {
      ok: false,
      error: `\u201C${file.name}\u201D is ${(file.size / 1024 / 1024).toFixed(1)} MB \u2014 the limit is 25 MB per image.`,
    };

  const mime = await sniffImageMime(file);
  if (!mime)
    return {
      ok: false,
      error: `\u201C${file.name}\u201D isn\u2019t a supported image. Use JPG, PNG, WEBP, GIF, AVIF or BMP.`,
    };

  if (opts.decode) {
    let decoded;
    try {
      decoded = await decodeImage(file);
    } catch {
      return {
        ok: false,
        error: `\u201C${file.name}\u201D looks corrupt or can\u2019t be decoded by this browser.`,
      };
    }
    const { width, height } = decoded;
    decoded.close();
    if (width > MAX_INPUT_DIMENSION || height > MAX_INPUT_DIMENSION)
      return { ok: false, error: "That image is too large to process safely in the browser." };
    if (width * height > MAX_INPUT_PIXELS)
      return { ok: false, error: "That image has too many megapixels to process safely in the browser." };
  }
  return { ok: true, mime };
}

/** Validate + fully decode a file into workspace-ready ImageInfo. */
export async function loadImageInfo(file: File): Promise<ImageInfo> {
  const check = await validateImageFile(file);
  if (!check.ok) throw new Error(check.error);
  const decoded = await decodeImage(file);
  const info: ImageInfo = {
    file,
    previewUrl: URL.createObjectURL(file),
    width: decoded.width,
    height: decoded.height,
    mime: check.mime,
    size: file.size,
  };
  decoded.close();
  return info;
}

export function validateOutputDimensions(
  width: number,
  height: number
): string | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1)
    return "Width and height must be at least 1px.";
  if (width > MAX_OUTPUT_DIMENSION || height > MAX_OUTPUT_DIMENSION)
    return `Maximum output dimension is ${MAX_OUTPUT_DIMENSION}px per side.`;
  if (width * height > MAX_OUTPUT_PIXELS)
    return "That output size is too large \u2014 reduce the dimensions.";
  return null;
}
