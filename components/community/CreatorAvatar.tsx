import { initialsFor } from "@/lib/supabase/profile";
import { frameById } from "@/lib/membership/frames";

/** Community avatar: renders custom uploaded profile photo when present,
 *  with support for avatar frames and graceful fallback to the initials medallion. */
export default function CreatorAvatar({
  displayName,
  username,
  avatarUrl,
  frameId,
  size = 38,
}: {
  displayName?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  frameId?: string | null;
  size?: number;
}) {
  const label = displayName?.trim() || username || "?";
  const frame = frameById(frameId);
  const hasFrame = frame.id !== "frame-none";

  const frameStyle: React.CSSProperties = hasFrame
    ? {
        boxShadow: `0 0 0 2px ${frame.borderColor}, 0 0 10px ${frame.glowColor}`,
      }
    : {};

  if (avatarUrl) {
    return (
      <span
        className={`ff-avatar-frame ${hasFrame ? `ff-${frame.id}` : ""}`}
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          overflow: "hidden",
          flexShrink: 0,
          display: "inline-block",
          background: "#eef1ff",
          ...frameStyle,
        }}
      >
        <img
          src={avatarUrl}
          alt={label}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            borderRadius: "50%",
            display: "block",
          }}
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      </span>
    );
  }

  return (
    <span
      aria-hidden
      className={`ff-avatar-frame ${hasFrame ? `ff-${frame.id}` : ""}`}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: "#eef1ff",
        color: "#245bff",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.max(11, Math.round(size * 0.36)),
        fontWeight: 700,
        flexShrink: 0,
        ...frameStyle,
      }}
    >
      {initialsFor(label)}
    </span>
  );
}
