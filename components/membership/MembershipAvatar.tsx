import type { CSSProperties } from "react";
import { MEMBERSHIP_TIERS, type IdentityTier } from "@/lib/membership/tiers";
import { resolveAvatar } from "@/lib/membership/avatars";
import { frameById } from "@/lib/membership/frames";

/**
 * Profile avatar with an optional animated membership ring and avatar frame.
 * - Free ("free" tier): plain gradient-initials avatar — the selected
 *   free-tier avatar gradient where usable, never any premium motion.
 * - Paid tiers: the same core avatar wrapped in a continuously rotating
 *   conic-gradient ring (tier colours/duration from lib/membership/tiers),
 *   a breathing outer aura, and two tiny twinkling glints. The core
 *   (initials/avatar pattern) stays fully visible and unclipped.
 * - `avatarId` selects a catalog avatar (lib/membership/avatars); locked
 *   or unknown ids gracefully fall back to the free default, so a
 *   downgrade never breaks identity.
 * - `avatarUrl` displays custom uploaded profile photo.
 * - `frameId` applies subtle decorative border or achievement/premium frame.
 * Purely presentational: `tier` must come from server-verified
 * entitlement state (see useMembership), never from client claims.
 */
export default function MembershipAvatar({
  tier,
  initials,
  size = 44,
  fontSize = 13,
  style,
  avatarId,
  avatarUrl,
  frameId,
}: {
  tier: IdentityTier;
  initials: string;
  size?: number;
  fontSize?: number;
  style?: CSSProperties;
  avatarId?: string | null;
  avatarUrl?: string | null;
  frameId?: string | null;
}) {
  const def = resolveAvatar(avatarId, tier);
  const frame = frameById(frameId);
  const hasFrame = frame.id !== "frame-none";

  const frameStyle: CSSProperties = hasFrame
    ? {
        boxShadow: `0 0 0 2px ${frame.borderColor}, 0 0 10px ${frame.glowColor}`,
      }
    : {};

  const coreStyle: CSSProperties = {
    width: size,
    height: size,
    borderRadius: 999,
    background: def.gradient,
    color: "#fff",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize,
    fontWeight: 700,
    overflow: "hidden",
    position: "relative",
    ...frameStyle,
  };

  const core = (
    <>
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt=""
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            borderRadius: 999,
            display: "block",
          }}
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <>
          {def.pattern !== "plain" && (
            <span aria-hidden className={`av-pattern avp-${def.pattern}`} />
          )}
          <span className="av-label">{initials}</span>
        </>
      )}
    </>
  );

  if (tier === "free") {
    return (
      <span
        aria-hidden
        className={`av-core ff-avatar-frame ${hasFrame ? `ff-${frame.id}` : ""}`}
        style={{ ...coreStyle, flexShrink: 0, ...style }}
      >
        {core}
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
    <span className={`mem-avatar ff-avatar-frame ${hasFrame ? `ff-${frame.id}` : ""}`} style={{ ...vars, ...style }}>
      <span className="mem-avatar-aura" aria-hidden />
      <span className="mem-avatar-ring" style={{ width: size, height: size }}>
        <span aria-hidden className="mem-avatar-core av-core" style={{ ...coreStyle, width: "100%", height: "100%" }}>
          {core}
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
