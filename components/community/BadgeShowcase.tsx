"use client";

import { ShieldCheck, Award, BookOpen, Zap, GitFork, DownloadCloud } from "lucide-react";
import { badgeById } from "@/lib/community/badges";

interface BadgeShowcaseProps {
  badgeIds?: string[];
  compact?: boolean;
}

const BADGE_ICONS: Record<string, React.ComponentType<{ size: number; style?: React.CSSProperties }>> = {
  verified_creator: ShieldCheck,
  early_member: Award,
  community_contributor: BookOpen,
  tool_expert: Zap,
  workflow_publisher: GitFork,
  resource_contributor: DownloadCloud,
};

export default function BadgeShowcase({ badgeIds = [], compact = false }: BadgeShowcaseProps) {
  if (!badgeIds.length) return null;

  return (
    <div
      aria-label="Profile achievements"
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: compact ? 6 : 8,
        alignItems: "center",
      }}
    >
      {badgeIds.map((id) => {
        const def = badgeById(id);
        if (!def) return null;
        const Icon = BADGE_ICONS[id] ?? Award;

        return (
          <span
            key={id}
            title={`${def.label}: ${def.description}`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: compact ? 4 : 6,
              padding: compact ? "2px 7px" : "4px 10px",
              borderRadius: 999,
              background: def.bgColor,
              color: def.color,
              fontSize: compact ? 11 : 12,
              fontWeight: 700,
              letterSpacing: "-0.01em",
              border: `1px solid ${def.color}25`,
            }}
          >
            <Icon size={compact ? 12 : 13} />
            <span>{def.label}</span>
          </span>
        );
      })}
    </div>
  );
}
