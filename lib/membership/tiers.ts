/**
 * Membership identity configuration — the single source of truth for how
 * each paid FileFlow tier looks when animated. Pure + client-safe.
 *
 * Existing paid tiers on the pricing page (inspected, unchanged):
 *   - Pro  ($8/mo self-serve; billed monthly or yearly — same tier,
 *     same identity) → flowing FileFlow blue → violet → sky.
 *   - Team ($24/seat/mo, "Talk to us") → champagne gold / platinum /
 *     bronze with a teal glint, slower and more layered.
 * Free ("Starter" on the pricing page) has NO paid identity: normal
 * avatar, no badge, ever.
 *
 * Team has no self-serve entitlement in the backend yet. Its theme is
 * fully defined here so it lights up automatically the moment real Team
 * entitlements exist — the resolver below never invents one.
 *
 * Developer is a special trusted account (one verified email,
 * meetspace16@gmail.com), NOT a purchasable plan: tierForPlan never
 * returns it and no payment/subscription backs it. It is resolved
 * server-side only (lib/membership/resolve.ts) as an entitlement
 * override granting every implemented Free/Pro/Team capability,
 * unlimited credits, and the developer avatar collection. It does not
 * bypass RLS, ownership, or private chat/sharing authorization.
 */

export type MembershipTierId = "pro" | "team" | "developer";
export type IdentityTier = "free" | MembershipTierId;

export interface TierTheme {
  id: MembershipTierId;
  /** Badge label exactly as named on the pricing page. */
  label: string;
  /** Conic ring stops (flowing luminous movement). */
  colors: { c1: string; c2: string; c3: string };
  /** Soft aura tint (breathing radial glow + badge shadow). */
  aura: string;
  /** Sparkle dot colour. */
  spark: string;
  ringDurationS: number;
  auraDurationS: number;
  badgeFlowDurationS: number;
  /** Animated badge background (endpoints match for a seamless loop). */
  badgeBackground: string;
  badgeForeground: string;
  badgeBorder: string;
}

export const MEMBERSHIP_TIERS: Record<MembershipTierId, TierTheme> = {
  pro: {
    id: "pro",
    label: "Pro",
    colors: { c1: "#245BFF", c2: "#8E4EC6", c3: "#38BDF8" },
    aura: "rgba(91, 92, 255, 0.55)",
    spark: "#BFD4FF",
    ringDurationS: 6,
    auraDurationS: 4.5,
    badgeFlowDurationS: 5,
    badgeBackground:
      "linear-gradient(110deg, #173FAE 0%, #245BFF 32%, #8E4EC6 62%, #38BDF8 82%, #173FAE 100%)",
    badgeForeground: "#FFFFFF",
    badgeBorder: "rgba(255,255,255,0.35)",
  },
  team: {
    id: "team",
    label: "Team",
    colors: { c1: "#E8B84B", c2: "#F3E5C0", c3: "#2DD4BF" },
    aura: "rgba(232, 184, 75, 0.5)",
    spark: "#FFE9B8",
    ringDurationS: 9,
    auraDurationS: 6,
    badgeFlowDurationS: 7,
    badgeBackground:
      "linear-gradient(110deg, #2A1E08 0%, #7A5514 28%, #E8B84B 50%, #B07D2B 72%, #2A1E08 100%)",
    badgeForeground: "#FFE9B8",
    badgeBorder: "rgba(255, 233, 184, 0.45)",
  },
  developer: {
    id: "developer",
    label: "Developer",
    // Signal cyan → emerald → lime on deep petrol: deliberately outside
    // the Pro (blue/violet/sky) and Team (gold/platinum/teal) families.
    colors: { c1: "#22D3EE", c2: "#34D399", c3: "#A3E635" },
    aura: "rgba(34, 211, 238, 0.5)",
    spark: "#CCFBF1",
    ringDurationS: 8,
    auraDurationS: 5,
    badgeFlowDurationS: 6,
    badgeBackground:
      "linear-gradient(110deg, #04211C 0%, #065F46 30%, #34D399 55%, #22D3EE 80%, #04211C 100%)",
    badgeForeground: "#ECFDF5",
    badgeBorder: "rgba(167, 243, 208, 0.45)",
  },
};

/** Map a stored plan id to its identity tier (monthly/yearly share one). */
export function tierForPlan(plan: string | null | undefined): MembershipTierId | null {
  if (plan === "pro_monthly" || plan === "pro_yearly" || plan === "pro") return "pro";
  if (plan === "team") return "team";
  return null;
}

export interface EntitlementLikeForIdentity {
  plan?: string | null;
  status?: string | null;
  current_period_end?: string | null;
}

/**
 * Which identity (if any) an entitlement row earns right now.
 * - Active paid period → that tier.
 * - Cancelled but period not yet ended → identity retained until expiry.
 * - Expired / completed / refunded / unknown / Free → "free" (no effects).
 * This reads server-verified entitlement state only — callers must pass
 * the row fetched from the server, never client-side claims.
 */
export function identityTierForEntitlement(
  e: EntitlementLikeForIdentity | null | undefined,
  now: Date = new Date()
): IdentityTier {
  if (!e) return "free";
  const tier = tierForPlan(e.plan);
  if (!tier) return "free";
  if (e.status !== "active" && e.status !== "cancelled") return "free";
  if (!e.current_period_end) return "free";
  const end = new Date(e.current_period_end);
  if (Number.isNaN(end.getTime()) || end.getTime() <= now.getTime()) return "free";
  return tier;
}

export function tierTheme(tier: MembershipTierId): TierTheme {
  return MEMBERSHIP_TIERS[tier];
}

/** True for every identity that is not Free (paid tiers + Developer). */
export function isPaidIdentity(tier: IdentityTier): boolean {
  return tier !== "free";
}
