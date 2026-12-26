"use client";

import { useState, useEffect } from "react";
import { Check, EyeOff, Circle, BellOff, Clock, MinusCircle } from "lucide-react";

export type PresenceState = "online" | "away" | "busy" | "dnd" | "invisible";

interface PresenceStatusPickerProps {
  initialStatus?: PresenceState;
  initialCustomStatus?: string | null;
  onUpdated?: (status: PresenceState, customStatus: string | null) => void;
}

const STATUS_OPTIONS: Array<{
  value: PresenceState;
  label: string;
  description: string;
  color: string;
}> = [
  { value: "online", label: "Online", description: "Active and available across FileFlow", color: "#10b981" },
  { value: "away", label: "Away", description: "Temporarily away from device", color: "#f59e0b" },
  { value: "busy", label: "Busy", description: "Focused on work — chat responses delayed", color: "#ef4444" },
  { value: "dnd", label: "Do Not Disturb", description: "Focused mode — notifications silenced", color: "#dc2626" },
  { value: "invisible", label: "Invisible", description: "Appear completely offline to friends and all users", color: "#64748b" },
];

export default function PresenceStatusPicker({
  initialStatus = "online",
  initialCustomStatus = "",
  onUpdated,
}: PresenceStatusPickerProps) {
  const [status, setStatus] = useState<PresenceState>(initialStatus);
  const [customStatus, setCustomStatus] = useState(initialCustomStatus || "");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const savePresence = async (newStatus: PresenceState, newCustom: string) => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/presence/heartbeat", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: newStatus,
          customStatus: newCustom.trim() || null,
        }),
      });
      if (res.ok) {
        setStatus(newStatus);
        setCustomStatus(newCustom);
        onUpdated?.(newStatus, newCustom.trim() || null);
        setMsg("Status updated.");
        setTimeout(() => setMsg(null), 3000);
      }
    } catch {
      /* fail soft */
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ marginTop: 28, scrollMarginTop: 90 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ fontSize: 14.5, fontWeight: 700, margin: 0 }}>Presence & Custom Status</h3>
        <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
          Visible across Friends, Chat, and Creator interactions
        </span>
      </div>

      <div style={{ marginTop: 14, display: "grid", gap: 12 }}>
        {/* Presence State Pills */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {STATUS_OPTIONS.map((opt) => {
            const isSelected = status === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => void savePresence(opt.value, customStatus)}
                disabled={saving}
                title={opt.description}
                style={{
                  padding: "8px 14px",
                  borderRadius: 12,
                  border: `1.5px solid ${isSelected ? "var(--blue, #245bff)" : "var(--line, #e2e8f0)"}`,
                  background: isSelected ? "rgba(36, 91, 255, 0.05)" : "var(--surface)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                  fontWeight: 650,
                  color: isSelected ? "var(--blue, #245bff)" : "var(--ink, #0f172a)",
                  transition: "all 0.15s ease",
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: opt.color,
                    flexShrink: 0,
                  }}
                />
                {opt.label}
              </button>
            );
          })}
        </div>

        {status === "invisible" && (
          <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 4px", display: "flex", alignItems: "center", gap: 6 }}>
            <EyeOff size={13} />
            Invisible mode active: Other users see you as offline. Your online status and activity are hidden.
          </p>
        )}

        {/* Custom Status Message Input */}
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="text"
            placeholder="Set a short status (e.g. In deep focus, Working on workflows)"
            value={customStatus}
            onChange={(e) => setCustomStatus(e.target.value.slice(0, 80))}
            maxLength={80}
            style={{
              flex: "1 1 260px",
              padding: "9px 14px",
              borderRadius: 12,
              border: "1px solid var(--line, #e2e8f0)",
              background: "var(--surface)",
              fontSize: 13,
            }}
          />
          <button
            type="button"
            onClick={() => void savePresence(status, customStatus)}
            disabled={saving}
            className="btn btn-dark"
            style={{ padding: "9px 16px", fontSize: 13, fontWeight: 650 }}
          >
            Update Status
          </button>
          {customStatus && (
            <button
              type="button"
              onClick={() => void savePresence(status, "")}
              disabled={saving}
              className="btn btn-ghost"
              style={{ padding: "9px 12px", fontSize: 12.5 }}
            >
              Clear
            </button>
          )}
        </div>

        {msg && <p role="status" style={{ fontSize: 12.5, color: "#065f46", margin: 0 }}>{msg}</p>}
      </div>
    </div>
  );
}
