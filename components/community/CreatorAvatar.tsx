import { initialsFor } from "@/lib/supabase/profile";

/** Community avatar: initials medallion (creator avatars contain no
 *  uploaded images anywhere in FileFlow, so nothing to misrender). */
export default function CreatorAvatar({
  displayName,
  username,
  size = 38,
}: {
  displayName?: string | null;
  username?: string | null;
  size?: number;
}) {
  const label = displayName?.trim() || username || "?";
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
