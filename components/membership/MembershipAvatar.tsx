import type { CSSProperties } from "react";
import { MEMBERSHIP_TIERS, type IdentityTier } from "@/lib/membership/tiers";

/**
 * Profile avatar with an optional animated membership ring.
 * - Free ("free" tier): renders exactly the plain gradient-initials
 *   avatar FileFlow has always had — no ring, aura or sparkles.
 * - Paid tiers: the same core avatar, wrapped in a continuously rotating
 *   conic-gradient ring (tier colours/duration from lib/membership/tiers),
 *   a breathing outer aura, and two tiny twinkling glints. The core
 *   (initials/photo) stays fully visible and unclipped.
 * Purely presentational: the `tier` prop must come from server-verified
 * entitlement state (see useMembership), never from client claims.
 */
export default function MembershipAvatar({
  tier,
  initials,
  size = 44,
  fontSize = 13,
  style,
}: {
  tier: IdentityTier;
  initials: string;
  size?: number;
  fontSize?: number;
  style?: CSSProperties;
}) {
  const coreStyle: CSSProperties = {
    width: size,
    height: size,
    borderRadius: 999,
    background: "linear-gradient(135deg, var(--blue), #8E4EC6)",
    color: "#fff",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize,
    fontWeight: 700,
  };

  if (tier === "free") {
    return (
      <span aria-hidden style={{ ...coreStyle, flexShrink: 0, ...style }}>
        {initials}
      </span>
    );
  }

  const theme = MEMBERSHIP_TIERS[tier];
  const vars = {
    "--mem-c1": theme.colors.c1,
    "--mem-c2": theme.colors.c2,
    "--mem-c3": theme.colors.c3,
    "--mem-aura": theme.aura,
    "--mem-spark": theme.spark,
    "--mem-ring-dur": `${theme.ringDurationS}s`,
    "--mem-aura-dur": `${theme.auraDurationS}s`,
  } as CSSProperties;

  const spark = Math.max(4, Math.round(size * 0.11));
  return (
    <span className="mem-avatar" style={{ ...vars, ...style }}>
      <span className="mem-avatar-aura" aria-hidden />
      <span className="mem-avatar-ring" style={{ width: size, height: size }}>
        <span aria-hidden className="mem-avatar-core" style={{ ...coreStyle, width: "100%", height: "100%" }}>
          {initials}
        </span>
      </span>
      <span
        className="mem-sparkle" aria-hidden
        style={{ width: spark, height: spark, top: size * 0.04, right: size * 0.16 }}
      />
      <span
        className="mem-sparkle" aria-hidden
        style={{ width: spark * 0.75, height: spark * 0.75, bottom: size * 0.1, left: size * 0.12, animationDelay: "1.4s" }}
      />
    </span>
  );
}
