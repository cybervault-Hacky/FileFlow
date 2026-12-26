import { initialsFor } from "@/lib/supabase/profile";

/** Community avatar: renders custom uploaded profile photo when present,
 *  gracefully falling back to the polished initials medallion. */
export default function CreatorAvatar({
  displayName,
  username,
  avatarUrl,
  size = 38,
}: {
  displayName?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  size?: number;
}) {
  const label = displayName?.trim() || username || "?";

  if (avatarUrl) {
    return (
      <span
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          overflow: "hidden",
          flexShrink: 0,
          display: "inline-block",
          background: "#eef1ff",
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
      }}
    >
      {initialsFor(label)}
    </span>
  );
}
