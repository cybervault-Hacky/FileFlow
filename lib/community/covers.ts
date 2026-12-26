/**
 * Profile Cover Presets and Custom Upload Configuration
 */

export interface CoverPreset {
  id: string;
  label: string;
  gradient: string;
}

export const COVER_PRESETS: CoverPreset[] = [
  {
    id: "midnight",
    label: "Midnight Indigo",
    gradient: "linear-gradient(135deg, #0f172a, #1e1b4b 60%, #245bff)",
  },
  {
    id: "aurora",
    label: "Aurora Emerald",
    gradient: "linear-gradient(135deg, #064e3b, #047857 55%, #10b981)",
  },
  {
    id: "sunset",
    label: "Sunset Ember",
    gradient: "linear-gradient(135deg, #831843, #be123c 60%, #f43f5e)",
  },
  {
    id: "slate",
    label: "Slate Steel",
    gradient: "linear-gradient(135deg, #1e293b, #334155 60%, #64748b)",
  },
  {
    id: "cyber",
    label: "Cyber Matrix",
    gradient: "linear-gradient(135deg, #111827, #312e81 55%, #7c3aed)",
  },
];

export const DEFAULT_COVER_PRESET = COVER_PRESETS[0];

export function coverPresetById(id: string | null | undefined): CoverPreset {
  if (!id) return DEFAULT_COVER_PRESET;
  return COVER_PRESETS.find((p) => p.id === id) ?? DEFAULT_COVER_PRESET;
}

export const MAX_COVER_FILE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MIN_COVER_WIDTH = 600;
export const MIN_COVER_HEIGHT = 200;
export const MAX_COVER_WIDTH = 3840;
export const MAX_COVER_HEIGHT = 1440;

/** Sniff cover image magic bytes. Allows JPEG, PNG, and WebP. */
export function sniffCoverMime(head: Uint8Array): { mime: string; ext: string } | null {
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
  // WebP: RIFF ... WEBP
  const riff = String.fromCharCode(head[0], head[1], head[2], head[3]);
  const webp = String.fromCharCode(head[8], head[9], head[10], head[11]);
  if (riff === "RIFF" && webp === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export function extractCoverStoragePath(url: string | null | undefined, userId: string): string | null {
  if (!url || typeof url !== "string") return null;
  const match = url.match(new RegExp(`profile-covers/(${userId}/[^?#]+)`));
  return match ? match[1] : null;
}
