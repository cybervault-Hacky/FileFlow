/**
 * Target-file-size compression by deterministic quality search.
 *
 * JPEG/WebP size rises monotonically with quality, so a bounded
 * binary search finds the highest quality whose output fits the
 * target — or, when even the lowest quality overshoots (possible
 * with noisy sources), returns the smallest result honestly flagged
 * `achieved: false`. An exact target byte count is never promised:
 * encoders quantize, so the result is "at or under target" at best.
 *
 * The encoder is injected so the search itself is pure and unit
 * testable without a browser canvas.
 */

export interface TargetEncodeResult {
  size: number;
  blob?: Blob;
  url?: string;
  [key: string]: unknown;
}

export interface TargetCompressOutcome<T extends TargetEncodeResult> {
  result: T;
  quality: number;
  achieved: boolean;
  attempts: number;
}

export const TARGET_SEARCH = {
  minQuality: 0.02,
  maxQuality: 0.95,
  maxIterations: 8,
} as const;

/**
 * @param encode  encode at a given 0..1 quality, returning at least {size}
 * @param targetBytes  aim to be at or under this many bytes
 * @param lossless  PNG-style encoding ignores quality — single pass only
 */
export async function compressToTargetSize<T extends TargetEncodeResult>(
  encode: (quality: number) => Promise<T>,
  targetBytes: number,
  opts: { lossless?: boolean } = {}
): Promise<TargetCompressOutcome<T>> {
  if (!Number.isFinite(targetBytes) || targetBytes <= 0) {
    throw new Error("Set a positive target file size first.");
  }
  if (opts.lossless) {
    const result = await encode(1);
    return { result, quality: 1, achieved: result.size <= targetBytes, attempts: 1 };
  }

  let lo: number = TARGET_SEARCH.minQuality;
  let hi: number = TARGET_SEARCH.maxQuality;
  let bestUnder: { result: T; quality: number } | null = null;
  let smallest: { result: T; quality: number } | null = null;
  let attempts = 0;

  // First probe the middle so `smallest` is always populated on exit.
  let mid = (lo + hi) / 2;
  for (let i = 0; i < TARGET_SEARCH.maxIterations; i++) {
    const result = await encode(mid);
    attempts++;
    if (!smallest || result.size < smallest.result.size) smallest = { result, quality: mid };
    if (result.size <= targetBytes) {
      // Fits — record it and search higher qualities for a closer fit.
      bestUnder = { result, quality: mid };
      lo = mid;
    } else {
      // Overshoots — search lower qualities only.
      hi = mid;
    }
    if (hi - lo < 0.005) break;
    mid = (lo + hi) / 2;
    if (mid <= TARGET_SEARCH.minQuality || mid >= TARGET_SEARCH.maxQuality) break;
  }

  // Guarantee the minimum-quality floor was probed when nothing fit:
  // the search interval collapsed toward `lo`, so probe it directly
  // unless we already have an under-target result.
  if (!bestUnder && smallest && smallest.quality > TARGET_SEARCH.minQuality) {
    const floorResult = await encode(TARGET_SEARCH.minQuality);
    attempts++;
    if (floorResult.size < smallest.result.size) smallest = { result: floorResult, quality: TARGET_SEARCH.minQuality };
    if (floorResult.size <= targetBytes) bestUnder = { result: floorResult, quality: TARGET_SEARCH.minQuality };
  }

  if (bestUnder) return { result: bestUnder.result, quality: bestUnder.quality, achieved: true, attempts };
  const fallback = smallest as { result: T; quality: number };
  return { result: fallback.result, quality: fallback.quality, achieved: false, attempts };
}
