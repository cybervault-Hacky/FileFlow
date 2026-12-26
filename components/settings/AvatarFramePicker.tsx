"use client";

import { useState } from "react";
import { Check, Lock, Loader2, Sparkles } from "lucide-react";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import { AVATAR_FRAMES, canUseFrame, type AvatarFrameDef } from "@/lib/membership/frames";
import type { IdentityTier } from "@/lib/membership/tiers";

interface AvatarFramePickerProps {
  tier: IdentityTier;
  initials: string;
  avatarId: string;
  avatarUrl: string | null;
  currentFrameId: string;
  unlockedAchievements?: string[];
  onSaved: (frameId: string) => void;
}

export default function AvatarFramePicker({
  tier,
  initials,
  avatarId,
  avatarUrl,
  currentFrameId,
  unlockedAchievements = [],
  onSaved,
}: AvatarFramePickerProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const select = async (frame: AvatarFrameDef) => {
    setMsg(null);
    setErr(null);

    if (!canUseFrame(frame, tier, unlockedAchievements)) {
      if (frame.requiredTier === "developer") {
        setErr("This frame is exclusive to the FileFlow Developer account.");
      } else if (frame.requiredTier === "team") {
        setErr("This frame is exclusive to Team membership. Upgrade to unlock.");
      } else if (frame.requiredTier === "pro") {
        setErr("This frame is exclusive to Pro membership. Upgrade to unlock.");
      } else if (frame.requiredAchievement) {
        setErr(`Unlock the "${frame.label}" achievement to use this frame.`);
      }
      return;
    }

    if (frame.id === currentFrameId) return;

    setBusyId(frame.id);
    try {
      const res = await fetch("/api/profile/frame", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frameId: frame.id }),
      });

      const data = (await res.json().catch(() => null)) as { frameId?: string; error?: string } | null;
      if (!res.ok || !data?.frameId) {
        setErr(data?.error || "Failed to update avatar frame.");
        return;
      }

      onSaved(data.frameId);
      setMsg("Avatar frame updated and active across FileFlow.");
    } catch {
      setErr("Couldn't save avatar frame — check connection and try again.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ marginTop: 28, scrollMarginTop: 90 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ fontSize: 14.5, fontWeight: 700, margin: 0 }}>Avatar Frames & Borders</h3>
        <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
          Classic borders · Achievement awards · Pro & Team exclusive visual frames
        </span>
      </div>

      <ul
        style={{
          marginTop: 14,
          listStyle: "none",
          padding: 0,
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
        }}
        aria-label="Choose avatar frame"
      >
        {AVATAR_FRAMES.map((frame) => {
          const locked = !canUseFrame(frame, tier, unlockedAchievements);
          const selected = frame.id === currentFrameId;

          let badgeLabel = "Free";
          if (frame.requiredTier === "developer") badgeLabel = "Developer";
          else if (frame.requiredTier === "team") badgeLabel = "Team";
          else if (frame.requiredTier === "pro") badgeLabel = "Pro";
          else if (frame.requiredAchievement) badgeLabel = "Achievement";

          return (
            <li key={frame.id}>
              <button
                type="button"
                onClick={() => void select(frame)}
                aria-pressed={selected}
                aria-label={locked ? `${frame.label} frame — locked (${badgeLabel})` : `${frame.label} frame${selected ? " (selected)" : ""}`}
                disabled={busyId === frame.id}
                title={frame.description}
                style={{
                  position: "relative",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 7,
                  padding: "12px 10px 10px",
                  width: 96,
                  borderRadius: 18,
                  border: `1.5px solid ${selected ? "var(--blue, #245bff)" : "var(--line, #e2e8f0)"}`,
                  background: selected ? "var(--bg, #f8fafc)" : "var(--surface, #ffffff)",
                  cursor: locked ? "not-allowed" : "pointer",
                  opacity: locked ? 0.7 : 1,
                  transition: "all 0.15s ease",
                }}
              >
                <MembershipAvatar
                  tier={tier}
                  avatarId={avatarId}
                  avatarUrl={avatarUrl}
                  frameId={frame.id}
                  initials={initials}
                  size={46}
                  fontSize={14}
                />
                <span style={{ fontSize: 11.5, fontWeight: 650, color: "var(--ink-2)", textAlign: "center", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", width: "100%" }}>
                  {frame.label.split("(")[0].trim()}
                </span>

                {locked ? (
                  <span style={{ display: "inline-flex", gap: 3, alignItems: "center", fontSize: 10, fontWeight: 700, color: "var(--muted)" }}>
                    <Lock size={10} /> {badgeLabel}
                  </span>
                ) : selected ? (
                  <span style={{ display: "inline-flex", gap: 3, alignItems: "center", fontSize: 10, fontWeight: 700, color: "var(--blue)" }}>
                    <Check size={10} /> Selected
                  </span>
                ) : (
                  <span style={{ fontSize: 10, fontWeight: 600, color: "var(--faint)" }}>{badgeLabel}</span>
                )}

                {busyId === frame.id && (
                  <Loader2 size={14} style={{ position: "absolute", top: 8, right: 8, animation: "spin 1s linear infinite", color: "var(--muted)" }} />
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {msg && <p role="status" style={{ marginTop: 12, fontSize: 13, color: "#0b6e4c", fontWeight: 600 }}>{msg}</p>}
      {err && <p role="alert" style={{ marginTop: 12, fontSize: 13, color: "#b3261e", fontWeight: 600 }}>{err}</p>}
    </div>
  );
}
