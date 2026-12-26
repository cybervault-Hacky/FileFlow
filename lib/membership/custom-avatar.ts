/**
 * Custom Avatar Upload Helpers
 * Magic byte sniffers, path extractors, and constants for avatar processing.
 */

export const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Sniff image format by magic bytes. Never trusts the filename or Content-Type header.
 * Allows ONLY JPEG, PNG, and WebP for avatars.
 */
export function sniffAvatarMime(head: Uint8Array): { mime: string; ext: string } | null {
  if (head.length < 12) return null;
  // JPEG: FF D8 FF
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    head[0] === 0x89 &&
    head[1] === 0x50 &&
    head[2] === 0x4e &&
    head[3] === 0x47 &&
    head[4] === 0x0d &&
    head[5] === 0x0a &&
    head[6] === 0x1a &&
    head[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  // WebP: 'RIFF' at 0..3 and 'WEBP' at 8..11
  const riff = String.fromCharCode(head[0], head[1], head[2], head[3]);
  const webp = String.fromCharCode(head[8], head[9], head[10], head[11]);
  if (riff === "RIFF" && webp === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

/** Extract storage path from an avatar public URL if it belongs to the avatars bucket. */
export function extractAvatarStoragePath(url: string | null | undefined, userId: string): string | null {
  if (!url || typeof url !== "string") return null;
  // Format: .../storage/v1/object/public/avatars/{userId}/avatar-...
  const match = url.match(new RegExp(`avatars/(${userId}/[^?#]+)`));
  return match ? match[1] : null;
}
