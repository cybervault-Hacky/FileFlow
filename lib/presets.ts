/**
 * Smart presets: factual standard export dimensions (built-in) plus
 * user-saved custom presets persisted locally in the browser.
 *
 * Custom-preset limits by tier: Free 3, Pro/Team/Developer unlimited
 * (enforced in the UI from the server-verified membership tier;
 * presets are local data, so there is no server surface to abuse —
 * credits for *processing* with a preset still go through the normal
 * server-authoritative quote/reserve flow).
 */
import type { IdentityTier } from "./membership/tiers";

export interface SizePreset {
  id: string;
  name: string;
  category: "Social" | "Video" | "Web & email" | "Documents" | "Custom";
  width: number;
  height: number;
  hint?: string;
}

export const BUILT_IN_PRESETS: SizePreset[] = [
  { id: "ig-post", name: "Instagram post", category: "Social", width: 1080, height: 1080, hint: "Square feed post" },
  { id: "ig-portrait", name: "Instagram portrait", category: "Social", width: 1080, height: 1350, hint: "4:5 feed post" },
  { id: "ig-story", name: "Instagram / TikTok story", category: "Social", width: 1080, height: 1920, hint: "9:16 vertical" },
  { id: "fb-post", name: "Facebook / LinkedIn post", category: "Social", width: 1200, height: 627, hint: "1.91:1 link post" },
  { id: "x-post", name: "X (Twitter) post", category: "Social", width: 1600, height: 900, hint: "16:9 landscape" },
  { id: "pin", name: "Pinterest pin", category: "Social", width: 1000, height: 1500, hint: "2:3 vertical" },
  { id: "yt-thumb", name: "YouTube thumbnail", category: "Video", width: 1280, height: 720, hint: "16:9" },
  { id: "yt-banner", name: "YouTube channel banner", category: "Video", width: 2560, height: 1440, hint: "Safe area is centred" },
  { id: "web-hero", name: "Website hero image", category: "Web & email", width: 1920, height: 1080, hint: "16:9 full-width" },
  { id: "web-standard", name: "Website standard", category: "Web & email", width: 1200, height: 800, hint: "3:2 content image" },
  { id: "email-attach", name: "Email attachment", category: "Web & email", width: 1200, height: 900, hint: "Keep under ~1 MB with compression" },
  { id: "avatar", name: "Profile avatar", category: "Social", width: 512, height: 512, hint: "Square crop" },
  { id: "a4-200", name: "A4 document @200dpi", category: "Documents", width: 1654, height: 2339, hint: "Print-ready page scan size" },
  { id: "resume-photo", name: "Résumé photo", category: "Documents", width: 600, height: 600, hint: "Square headshot" },
];

export const CUSTOM_PRESET_LIMITS: Record<IdentityTier, number> = {
  free: 3,
  pro: 9999,
  team: 9999,
  developer: 9999,
};

export function presetLimitForTier(tier: IdentityTier): number {
  return CUSTOM_PRESET_LIMITS[tier] ?? 3;
}

const STORAGE_KEY = "ff:custom-presets:v1";
export const MAX_PRESET_DIMENSION = 20000;

export function validateCustomPreset(input: { name: unknown; width: unknown; height: unknown }): SizePreset | string {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 40) return "Give the preset a name (up to 40 characters).";
  const width = typeof input.width === "number" ? Math.floor(input.width) : NaN;
  const height = typeof input.height === "number" ? Math.floor(input.height) : NaN;
  if (!Number.isFinite(width) || width < 1 || width > MAX_PRESET_DIMENSION) return `Width must be between 1 and ${MAX_PRESET_DIMENSION} px.`;
  if (!Number.isFinite(height) || height < 1 || height > MAX_PRESET_DIMENSION) return `Height must be between 1 and ${MAX_PRESET_DIMENSION} px.`;
  return { id: `custom-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`, name, category: "Custom", width, height };
}

export function loadCustomPresets(): SizePreset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is SizePreset =>
        typeof p === "object" && p !== null &&
        typeof (p as SizePreset).name === "string" &&
        Number.isFinite((p as SizePreset).width) &&
        Number.isFinite((p as SizePreset).height)
    );
  } catch {
    return [];
  }
}

export function saveCustomPresets(presets: SizePreset[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(presets.slice(0, 9999)));
  } catch {
    /* storage full/blocked — presets simply won't persist */
  }
}
