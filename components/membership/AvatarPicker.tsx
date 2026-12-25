"use client";
import { useState } from "react";
import { Check, Loader2, Lock } from "lucide-react";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import {
  canUseAvatar, pickableAvatars, requirementLabel, type AvatarDef,
} from "@/lib/membership/avatars";
import type { IdentityTier } from "@/lib/membership/tiers";

/**
 * Avatar collection picker (Settings → Profile avatar). Locked premium
 * avatars are previewable but NOT selectable; selection is re-validated
 * server-side (POST /api/profile/avatar) against real entitlements.
 */
export default function AvatarPicker({
  tier,
  initials,
  currentId,
  onSaved,
}: {
  tier: IdentityTier;
  initials: string;
  currentId: string;
  onSaved: (avatarId: string) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const select = async (def: AvatarDef) => {
    setMsg(null);
    setErr(null);
    if (!canUseAvatar(def, tier)) {
      setErr(`${def.label} is a ${requirementLabel(def.requiredTier)} avatar — upgrade to unlock it.`);
      return;
    }
    if (def.id === currentId) return;
    setBusyId(def.id);
    try {
      const res = await fetch("/api/profile/avatar", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarId: def.id }),
      });
      const data = (await res.json().catch(() => null)) as { avatarId?: string; code?: string } | null;
      if (!res.ok || !data?.avatarId) {
        setErr(data?.code === "avatar_locked" ? "That avatar is locked for your current plan." : "Couldn’t save that avatar — please try again.");
        return;
      }
      onSaved(data.avatarId);
      setMsg("Avatar updated — it now appears across FileFlow.");
    } catch {
      setErr("Couldn’t save that avatar — check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ marginTop: 26 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ fontSize: 14.5, fontWeight: 700 }}>Profile avatar</h3>
        <span style={{ fontSize: 12.5, color: "var(--muted)" }}>Free avatars for everyone · animated avatars with Pro · plus Team exclusives</span>
      </div>
      <ul style={{ marginTop: 14, listStyle: "none", padding: 0, display: "flex", flexWrap: "wrap", gap: 12 }} aria-label="Choose your avatar">
        {pickableAvatars().map((def) => {
          const locked = !canUseAvatar(def, tier);
          const selected = def.id === currentId;
          return (
            <li key={def.id}>
              <button
                type="button"
                onClick={() => void select(def)}
                aria-pressed={selected}
                aria-label={locked ? `${def.label} avatar — locked (${requirementLabel(def.requiredTier)})` : `${def.label} avatar${selected ? " (selected)" : ""}`}
                disabled={busyId === def.id}
                style={{
                  position: "relative",
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 7,
                  padding: "12px 10px 10px", width: 92, borderRadius: 18,
                  border: `1.5px solid ${selected ? "var(--blue)" : "var(--line)"}`,
                  background: selected ? "var(--bg)" : "var(--surface)",
                  cursor: locked ? "not-allowed" : "pointer",
                  opacity: locked ? 0.72 : 1,
                }}
              >
                {/* Preview renders with the avatar's own tier so locked
                    premium looks are visible — selection stays gated. */}
                <MembershipAvatar
                  tier={def.requiredTier === "developer" ? "free" : def.requiredTier}
                  avatarId={def.id}
                  initials={initials}
                  size={46}
                  fontSize={14}
                />
                <span style={{ fontSize: 12, fontWeight: 650, color: "var(--ink-2)" }}>{def.label}</span>
                {locked ? (
                  <span style={{ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 10.5, fontWeight: 700, color: "var(--muted)" }}>
                    <Lock size={11} /> {requirementLabel(def.requiredTier)}
                  </span>
                ) : selected ? (
                  <span style={{ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 10.5, fontWeight: 700, color: "var(--blue)" }}>
                    <Check size={11} /> Selected
                  </span>
                ) : (
                  <span style={{ fontSize: 10.5, fontWeight: 600, color: "var(--faint)" }}>{requirementLabel(def.requiredTier)}</span>
                )}
                {busyId === def.id && (
                  <Loader2 size={14} style={{ position: "absolute", top: 8, right: 8, animation: "spin 1s linear infinite", color: "var(--muted)" }} />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {msg && <p role="status" style={{ marginTop: 12, fontSize: 13.5, color: "#0b6e4c", fontWeight: 600 }}>{msg}</p>}
      {err && <p role="alert" style={{ marginTop: 12, fontSize: 13.5, color: "#b3261e", fontWeight: 600 }}>{err}</p>}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
