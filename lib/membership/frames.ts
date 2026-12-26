/**
 * Avatar Frames & Premium Borders Catalog
 *
 * Single source of truth for avatar frames across FileFlow.
 * Pure and client-safe (no server imports).
 *
 * Entitlement rules:
 * - Free basic frames: selectable by all users.
 * - Pro frames: require an active Pro identity or higher.
 * - Team frames: require an active Team identity or higher.
 * - Developer frame: exclusive to the special Developer account.
 * - Achievement frames: require unlocking the respective deterministic achievement.
 */

import type { IdentityTier } from "./tiers";

export interface AvatarFrameDef {
  id: string;
  label: string;
  description: string;
  requiredTier: IdentityTier;
  requiredAchievement?: string;
  glowColor: string;
  borderColor: string;
}

export const AVATAR_FRAMES: AvatarFrameDef[] = [
  // --- Free basics ---
  {
    id: "frame-none",
    label: "Clean (None)",
    description: "Standard clean border without decorative frame",
    requiredTier: "free",
    borderColor: "transparent",
    glowColor: "transparent",
  },
  {
    id: "frame-classic",
    label: "Classic Platinum",
    description: "Subtle silver border ring",
    requiredTier: "free",
    borderColor: "#94a3b8",
    glowColor: "rgba(148, 163, 184, 0.3)",
  },

  // --- Achievement frames ---
  {
    id: "frame-early",
    label: "Early Member",
    description: "Bronze and amber beveled ring celebrating early platform adoption",
    requiredTier: "free",
    requiredAchievement: "early_member",
    borderColor: "#d97706",
    glowColor: "rgba(217, 119, 6, 0.35)",
  },
  {
    id: "frame-contributor",
    label: "Community Contributor",
    description: "Emerald accented border ring for community publishers",
    requiredTier: "free",
    requiredAchievement: "community_contributor",
    borderColor: "#059669",
    glowColor: "rgba(5, 150, 105, 0.35)",
  },
  {
    id: "frame-expert",
    label: "Tool Expert",
    description: "Sapphire precision ring awarded for mastering FileFlow tools",
    requiredTier: "free",
    requiredAchievement: "tool_expert",
    borderColor: "#2563eb",
    glowColor: "rgba(37, 99, 235, 0.35)",
  },
  {
    id: "frame-publisher",
    label: "Workflow Master",
    description: "Amethyst workflow node ring for automation creators",
    requiredTier: "free",
    requiredAchievement: "workflow_publisher",
    borderColor: "#9333ea",
    glowColor: "rgba(147, 51, 234, 0.35)",
  },
  {
    id: "frame-verified",
    label: "Verified Crest",
    description: "Cobalt shield frame for verified creators",
    requiredTier: "free",
    requiredAchievement: "verified_creator",
    borderColor: "#245bff",
    glowColor: "rgba(36, 91, 255, 0.4)",
  },

  // --- Pro exclusive frames ---
  {
    id: "frame-aurora",
    label: "Aurora Wave",
    description: "Flowing chromatic blue and violet gradient border",
    requiredTier: "pro",
    borderColor: "#3b82f6",
    glowColor: "rgba(124, 58, 237, 0.45)",
  },
  {
    id: "frame-neon",
    label: "Electric Neon",
    description: "Vibrant electric cyan edge with soft ambient glow",
    requiredTier: "pro",
    borderColor: "#06b6d4",
    glowColor: "rgba(6, 182, 212, 0.55)",
  },
  {
    id: "frame-diamond",
    label: "Faceted Prism",
    description: "Modern geometric chamfered diamond border",
    requiredTier: "pro",
    borderColor: "#8b5cf6",
    glowColor: "rgba(236, 72, 153, 0.4)",
  },

  // --- Team exclusive frames ---
  {
    id: "frame-gold",
    label: "Brushed Gold",
    description: "Polished metallic gold bezel with dual luster rings",
    requiredTier: "team",
    borderColor: "#eab308",
    glowColor: "rgba(234, 179, 8, 0.4)",
  },
  {
    id: "frame-crest",
    label: "Imperial Crest",
    description: "Regal double-ring with crown and chevron accents",
    requiredTier: "team",
    borderColor: "#f59e0b",
    glowColor: "rgba(245, 158, 11, 0.45)",
  },

  // --- Developer exclusive frame ---
  {
    id: "frame-developer",
    label: "Developer Signal",
    description: "High-tech cyber emerald and cyan signal matrix ring",
    requiredTier: "developer",
    borderColor: "#10b981",
    glowColor: "rgba(34, 211, 238, 0.6)",
  },
];

export function frameById(id: string | null | undefined): AvatarFrameDef {
  if (!id) return AVATAR_FRAMES[0];
  return AVATAR_FRAMES.find((f) => f.id === id) ?? AVATAR_FRAMES[0];
}

/** Check if user can select this frame given their tier and unlocked achievements */
export function canUseFrame(
  frame: AvatarFrameDef,
  tier: IdentityTier,
  unlockedAchievements: string[] = []
): boolean {
  if (frame.requiredTier === "developer" && tier !== "developer") return false;
  if (frame.requiredTier === "team" && tier !== "team" && tier !== "developer") return false;
  if (frame.requiredTier === "pro" && tier !== "pro" && tier !== "team" && tier !== "developer") return false;
  if (frame.requiredAchievement && !unlockedAchievements.includes(frame.requiredAchievement)) {
    // Developer unlocks everything
    if (tier === "developer") return true;
    return false;
  }
  return true;
}

/** Resolve effective frame, falling back to 'frame-none' if locked or unknown */
export function resolveFrame(
  frameId: string | null | undefined,
  tier: IdentityTier,
  unlockedAchievements: string[] = []
): AvatarFrameDef {
  const frame = frameById(frameId);
  if (!canUseFrame(frame, tier, unlockedAchievements)) {
    return AVATAR_FRAMES[0];
  }
  return frame;
}
