/**
 * Video watermark masking helpers.
 *
 * Processing is deliberately browser-native and real-time: frames are
 * drawn from an HTMLVideoElement to canvas, the selected region is
 * blurred / filled / covered during the chosen time window, and the
 * canvas stream is recorded with MediaRecorder. There is no server
 * upload and no frame reconstruction — masking only hides pixels below
 * the mask, exactly like the image utility.
 */

export interface NormalizedRegion {
  /** Fractions of width/height (0..1), origin at the top-left. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export type VideoMaskMode = "blur" | "solid" | "overlay";

export const MAX_VIDEO_INPUT_BYTES = 512 * 1024 * 1024;
export const MAX_VIDEO_RANGE_SECONDS = 30 * 60;
export const MIN_VIDEO_REGION = 0.01;

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Clamp a normalized region fully inside the frame. */
export function clampNormalizedRegion(region: NormalizedRegion): NormalizedRegion {
  const w = Math.min(1 - MIN_VIDEO_REGION, Math.max(MIN_VIDEO_REGION, clamp01(region.w)));
  const h = Math.min(1 - MIN_VIDEO_REGION, Math.max(MIN_VIDEO_REGION, clamp01(region.h)));
  const x = Math.min(1 - w, Math.max(0, clamp01(region.x)));
  const y = Math.min(1 - h, Math.max(0, clamp01(region.y)));
  return { x, y, w, h };
}

export function regionToPixels(
  region: NormalizedRegion,
  width: number,
  height: number
): { x: number; y: number; w: number; h: number } {
  const r = clampNormalizedRegion(region);
  const w = Math.max(1, Math.min(width, Math.round(r.w * width)));
  const h = Math.max(1, Math.min(height, Math.round(r.h * height)));
  const x = Math.max(0, Math.min(width - w, Math.round(r.x * width)));
  const y = Math.max(0, Math.min(height - h, Math.round(r.y * height)));
  return { x, y, w, h };
}

export function validateVideoTimeRange(start: number, end: number, duration: number): string | null {
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(duration)) {
    return "Set a valid start and end time for the mask window.";
  }
  if (duration <= 0) return "This video’s duration couldn’t be read.";
  if (start < 0) return "The mask window can’t start before the video.";
  if (end <= start) return "The mask window end must be after its start.";
  if (end > duration + 0.05) return "The mask window extends past the end of this video.";
  if (end - start < 0.1) return "Choose a mask window of at least a tenth of a second.";
  if (end - start > MAX_VIDEO_RANGE_SECONDS) {
    return `Mask windows are capped at ${MAX_VIDEO_RANGE_SECONDS / 60} minutes per run so the browser recorder stays reliable.`;
  }
  return null;
}

export function isMaskActiveAt(time: number, start: number, end: number): boolean {
  return Number.isFinite(time) && time >= start && time <= end;
}

export function videoRangeProgress(currentTime: number, start: number, end: number): number {
  if (!Number.isFinite(currentTime) || end <= start) return 0;
  return Math.min(1, Math.max(0, (currentTime - start) / (end - start)));
}

/**
 * Ordered recorder formats, best-compatibility first. Actual support is
 * browser/encoder dependent, so callers must probe with
 * MediaRecorder.isTypeSupported and show an honest error when none fit.
 */
export const VIDEO_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
] as const;

export function chooseVideoMimeType(
  isSupported: (mimeType: string) => boolean
): string {
  for (const candidate of VIDEO_MIME_CANDIDATES) {
    try {
      if (isSupported(candidate)) return candidate;
    } catch {
      // Some engines throw for exotic codec strings — keep probing.
    }
  }
  return "";
}

export function extensionForVideoMime(mimeType: string): string {
  if (mimeType.includes("mp4")) return "mp4";
  if (mimeType.includes("webm")) return "webm";
  if (mimeType.includes("quicktime")) return "mov";
  return "webm";
}

export function buildVideoOutputFilename(originalName: string, extension: string): string {
  const base = originalName
    .replace(/\.[^.]+$/, "")
    .trim()
    .replace(/[^\w-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `${base || "video"}-masked.${extension}`;
}

export function validateVideoFile(file: File): string | null {
  if (file.size === 0) return `“${file.name}” is empty.`;
  if (file.size > MAX_VIDEO_INPUT_BYTES) {
    return `“${file.name}” is over the 512 MB browser-processing limit. Use a shorter clip or trim it first.`;
  }
  const looksLikeVideo =
    file.type.startsWith("video/") ||
    /\.(mp4|mov|webm|m4v|ogv)$/i.test(file.name);
  if (!looksLikeVideo) return `“${file.name}” doesn’t look like a video file.`;
  return null;
}
