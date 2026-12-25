import type { CSSProperties } from "react";
import { Sparkle } from "lucide-react";
import { MEMBERSHIP_TIERS, type IdentityTier } from "@/lib/membership/tiers";

/**
 * Animated membership pill for a paid tier. Each tier has its own flowing
 * gradient background, light sweep, luminous border + aura, and glints
 * (configuration in lib/membership/tiers). Free renders nothing.
 * The tier must come from server-verified entitlement state.
 */
export default function MembershipBadge({
  tier,
  size = "sm",
  style,
}: {
  tier: IdentityTier;
  size?: "sm" | "md";
  style?: CSSProperties;
}) {
  if (tier === "free") return null;
  const theme = MEMBERSHIP_TIERS[tier];
  const vars = {
    "--mem-aura": theme.aura,
    "--mem-spark": theme.spark,
    "--mem-badge-bg": theme.badgeBackground,
    "--mem-badge-fg": theme.badgeForeground,
    "--mem-badge-border": theme.badgeBorder,
    "--mem-aura-dur": `${theme.auraDurationS}s`,
    "--mem-flow-dur": `${theme.badgeFlowDurationS}s`,
  } as CSSProperties;
  const iconSize = size === "md" ? 11 : 10;

  return (
    <span className={`mem-badge ${size === "md" ? "mem-badge-md" : "mem-badge-sm"}`} style={{ ...vars, ...style }}>
      <Sparkle size={iconSize} strokeWidth={2.4} aria-hidden style={{ flexShrink: 0 }} />
      {theme.label}
      <span className="mem-badge-spark" aria-hidden style={{ top: 3, right: 8 }} />
      <span className="mem-badge-spark" aria-hidden style={{ bottom: 3, right: 20, animationDelay: "1.3s" }} />
    </span>
  );
}
