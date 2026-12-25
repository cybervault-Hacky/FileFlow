/**
 * Avatar collection — the single source of truth for selectable profile
 * avatars. Pure + client-safe (no server imports).
 *
 * Entitlement rules (server-enforced, see /api/profile/avatar):
 *   - Free avatars: usable by everyone, plain gradients, no animation.
 *   - Pro avatars: require an active Pro identity (tier "pro" or higher).
 *   - Team avatars: require an active Team identity ("team").
 *   - Developer avatars: require the special Developer identity
 *     ("developer") — the single verified trusted account resolved
 *     server-side in lib/membership/resolve.ts. Locked for all other
 *     tiers (shown greyed in the picker). No developer portal, API
 *     keys, or extra dashboards exist — this is identity only.
 *
 * Graceful fallback: `resolveAvatar` returns the free default whenever
 * the stored avatar is unknown or locked for the user's CURRENT tier
 * (e.g. after a downgrade/expiry) — identity degrades to the plain free
 * avatar instead of breaking.
 */
import type { IdentityTier } from "./tiers";

export type AvatarRequirement = IdentityTier;
export type AvatarPattern =
  | "plain"
  | "aurora"
  | "orbit"
  | "prism"
  | "eclipse"
  | "crest"
  | "halo"
  | "onyx";

export interface AvatarDef {
  id: string;
  label: string;
  requiredTier: AvatarRequirement;
  gradient: string;
  pattern: AvatarPattern;
}

export const DEFAULT_AVATAR_ID = "free-default";

export const AVATAR_CATALOG: AvatarDef[] = [
  // --- Free basics (no premium animation, polished plain gradients) ---
  { id: "free-default", label: "Classic", requiredTier: "free", gradient: "linear-gradient(135deg, #245BFF, #8E4EC6)", pattern: "plain" },
  { id: "free-sky", label: "Sky", requiredTier: "free", gradient: "linear-gradient(135deg, #38BDF8, #245BFF)", pattern: "plain" },
  { id: "free-mint", label: "Mint", requiredTier: "free", gradient: "linear-gradient(135deg, #34D399, #0E9F6E)", pattern: "plain" },
  { id: "free-peach", label: "Peach", requiredTier: "free", gradient: "linear-gradient(135deg, #FDBA74, #FB7185)", pattern: "plain" },
  { id: "free-lilac", label: "Lilac", requiredTier: "free", gradient: "linear-gradient(135deg, #C4B5FD, #8E4EC6)", pattern: "plain" },
  { id: "free-ink", label: "Ink", requiredTier: "free", gradient: "linear-gradient(135deg, #3D4149, #111318)", pattern: "plain" },
  // --- Pro (animated patterns; tier ring/aura/sparkles still apply) ---
  { id: "pro-aurora", label: "Aurora", requiredTier: "pro", gradient: "linear-gradient(135deg, #245BFF, #8E4EC6 55%, #38BDF8)", pattern: "aurora" },
  { id: "pro-orbit", label: "Orbit", requiredTier: "pro", gradient: "linear-gradient(135deg, #8E4EC6, #245BFF)", pattern: "orbit" },
  { id: "pro-prism", label: "Prism", requiredTier: "pro", gradient: "linear-gradient(135deg, #38BDF8, #7C3AED 55%, #EC4899)", pattern: "prism" },
  { id: "pro-eclipse", label: "Eclipse", requiredTier: "pro", gradient: "linear-gradient(135deg, #111318, #245BFF 70%)", pattern: "eclipse" },
  // --- Team (visibly distinct: crest/halo metalwork, not brighter Pro) ---
  { id: "team-crest", label: "Crest", requiredTier: "team", gradient: "linear-gradient(135deg, #B07D2B, #E8B84B 55%, #F3E5C0)", pattern: "crest" },
  { id: "team-halo", label: "Halo", requiredTier: "team", gradient: "linear-gradient(135deg, #2DD4BF, #E8B84B 80%)", pattern: "halo" },
  { id: "team-onyx", label: "Onyx", requiredTier: "team", gradient: "linear-gradient(135deg, #111318, #7A5514 60%, #E8B84B)", pattern: "onyx" },
  // --- Developer (special trusted account only; cyan/emerald family) ---
  { id: "dev-signal", label: "Signal", requiredTier: "developer", gradient: "linear-gradient(135deg, #22D3EE, #34D399 55%, #A3E635)", pattern: "aurora" },
  { id: "dev-circuit", label: "Circuit", requiredTier: "developer", gradient: "linear-gradient(135deg, #065F46, #34D399 55%, #22D3EE)", pattern: "orbit" },
  { id: "dev-core", label: "Core", requiredTier: "developer", gradient: "linear-gradient(135deg, #111318, #0F766E 60%, #22D3EE)", pattern: "prism" },
];

export function avatarById(id: string | null | undefined): AvatarDef | null {
  if (!id) return null;
  return AVATAR_CATALOG.find((a) => a.id === id) ?? null;
}

export const DEFAULT_AVATAR: AvatarDef =
  AVATAR_CATALOG.find((a) => a.id === DEFAULT_AVATAR_ID) ?? AVATAR_CATALOG[0];

/** free < pro < team < developer (special trusted account). */
export function tierRank(tier: AvatarRequirement): number {
  switch (tier) {
    case "free": return 0;
    case "pro": return 1;
    case "team": return 2;
    case "developer": return 3;
  }
}

export function canUseAvatar(def: AvatarDef, tier: IdentityTier): boolean {
  return tierRank(def.requiredTier) <= tierRank(tier);
}

/**
 * The avatar definition to RENDER for a stored avatar id + resolved
 * tier. Unknown ids and locked avatars (downgrade/expiry) fall back to
 * the free default — graceful degradation, never a broken identity.
 */
export function resolveAvatar(avatarId: string | null | undefined, tier: IdentityTier): AvatarDef {
  const def = avatarById(avatarId);
  if (!def || !canUseAvatar(def, tier)) return DEFAULT_AVATAR;
  return def;
}

export function effectiveAvatarId(avatarId: string | null | undefined, tier: IdentityTier): string {
  return resolveAvatar(avatarId, tier).id;
}

/** Avatars the picker may offer. Developer avatars are included so the
 *  developer account can select them; every other tier sees them locked. */
export function pickableAvatars(): AvatarDef[] {
  return [...AVATAR_CATALOG];
}

export function requirementLabel(requiredTier: AvatarRequirement): string {
  switch (requiredTier) {
    case "free": return "Free";
    case "pro": return "Pro";
    case "team": return "Team";
    case "developer": return "Developer";
  }
}
