import { BadgeCheck } from "lucide-react";

/**
 * FileFlow Verified Creator badge — shown only when a genuine,
 * Developer-approved badge record is active server-side. The tooltip
 * states exactly what was reviewed; it never implies file safety.
 */
export default function VerifiedBadge({ size = 16 }: { size?: number }) {
  return (
    <span
      role="img"
      aria-label="Verified Creator"
      title="Identity and creator trust reviewed by FileFlow."
      style={{ display: "inline-flex", alignItems: "center", color: "#245bff", flexShrink: 0 }}
    >
      <BadgeCheck size={size} strokeWidth={2.2} />
    </span>
  );
}
