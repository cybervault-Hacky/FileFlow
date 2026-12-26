"use client";

import { useEffect, useState } from "react";
import { Keyboard, RotateCcw, Check, AlertCircle, Edit2, X, ExternalLink } from "lucide-react";
import {
  DEFAULT_SHORTCUTS,
  RESERVED_BROWSER_SHORTCUTS,
  formatShortcutDisplay,
  normalizeShortcut,
  findShortcutConflict,
  type ShortcutDefinition,
} from "@/lib/shortcuts/types";

export default function KeyboardShortcutsEditor() {
  const [shortcuts, setShortcuts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [isMac, setIsMac] = useState(false);

  // Key recorder state
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [recordedCombo, setRecordedCombo] = useState<string>("");

  useEffect(() => {
    setIsMac(typeof navigator !== "undefined" && /Mac|iPod|iPhone|iPad/.test(navigator.platform));

    fetch("/api/shortcuts", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.shortcuts) {
          setShortcuts(data.shortcuts);
        } else {
          const defaults: Record<string, string> = {};
          for (const s of DEFAULT_SHORTCUTS) defaults[s.id] = s.defaultKeys;
          setShortcuts(defaults);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Handle key recorder keydown
  const handleRecordKeyDown = (e: React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (e.key === "Escape") {
      setRecordingId(null);
      setRecordedCombo("");
      return;
    }

    if (["Meta", "Control", "Alt", "Shift"].includes(e.key)) return;

    const isMod = e.metaKey || e.ctrlKey;
    const isAlt = e.altKey;
    const isShift = e.shiftKey;

    const parts: string[] = [];
    if (isMod) parts.push("Mod");
    if (isAlt) parts.push("Alt");
    if (isShift) parts.push("Shift");

    let keyChar = e.key.toUpperCase();
    if (e.key === "/") keyChar = "/";
    parts.push(keyChar);

    const combo = normalizeShortcut(parts.join("+"));
    setRecordedCombo(combo);
  };

  const handleApplyRecorded = async (id: string) => {
    if (!recordedCombo) return;
    setErr(null);
    setMsg(null);

    // Reserved check
    if (RESERVED_BROWSER_SHORTCUTS.has(recordedCombo)) {
      setErr(`'${recordedCombo}' is reserved by the browser or operating system.`);
      return;
    }

    // Conflict check
    const conflict = findShortcutConflict(id, recordedCombo, shortcuts);
    if (conflict) {
      setErr(`Shortcut '${recordedCombo}' is already assigned to '${conflict.conflictingTitle}'.`);
      return;
    }

    const next = { ...shortcuts, [id]: recordedCombo };
    setShortcuts(next);
    setRecordingId(null);
    setRecordedCombo("");

    // Persist via API
    setSaving(true);
    try {
      const res = await fetch("/api/shortcuts", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shortcuts: next }),
      });
      if (res.ok) {
        setMsg("Shortcut preferences saved.");
        window.dispatchEvent(new CustomEvent("fileflow:shortcuts-updated"));
      } else {
        const d = await res.json().catch(() => ({}));
        setErr(d.message || "Failed to save shortcut.");
      }
    } catch {
      setErr("Network error saving shortcut.");
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    if (!window.confirm("Reset all keyboard shortcuts to their default combinations?")) return;
    setResetting(true);
    setErr(null);
    setMsg(null);

    try {
      const res = await fetch("/api/shortcuts", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.ok) {
        const data = await res.json();
        if (data.shortcuts) setShortcuts(data.shortcuts);
        setMsg("All keyboard shortcuts restored to factory defaults.");
        window.dispatchEvent(new CustomEvent("fileflow:shortcuts-updated"));
      }
    } catch {
      setErr("Failed to restore default shortcuts.");
    } finally {
      setResetting(false);
    }
  };

  return (
    <div
      id="shortcuts"
      style={{
        marginTop: 22,
        background: "var(--surface)",
        border: "1px solid var(--line)",
        borderRadius: 24,
        padding: 26,
        scrollMarginTop: 90,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Keyboard size={18} style={{ color: "var(--blue)" }} />
          <h2 style={{ fontSize: 16.5, fontWeight: 700, margin: 0, letterSpacing: "-0.015em" }}>
            Keyboard Shortcuts 2.0
          </h2>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("fileflow:open-shortcuts-help"))}
            className="btn btn-ghost"
            style={{ padding: "6px 12px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            <ExternalLink size={13} /> View Reference Panel
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={resetting}
            className="btn btn-ghost"
            style={{ padding: "6px 12px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            <RotateCcw size={12} /> {resetting ? "Resetting…" : "Restore Defaults"}
          </button>
        </div>
      </div>

      <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, margin: "0 0 18px" }}>
        Rebind hotkeys for global navigation, command palette actions, and quick tool launches. Shortcuts are disabled while typing in text inputs.
      </p>

      {/* Shortcuts Table */}
      <div style={{ border: "1px solid var(--line)", borderRadius: 16, overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--faint)", background: "var(--bg-soft)", borderBottom: "1px solid var(--line)" }}>
              <th style={{ padding: "10px 16px", fontWeight: 650 }}>Action</th>
              <th style={{ padding: "10px 12px", fontWeight: 650 }}>Category</th>
              <th style={{ padding: "10px 16px", fontWeight: 650, textAlign: "right" }}>Keybinding</th>
            </tr>
          </thead>
          <tbody>
            {DEFAULT_SHORTCUTS.map((s) => {
              const activeCombo = shortcuts[s.id] ?? s.defaultKeys;
              const isRecording = recordingId === s.id;

              return (
                <tr key={s.id} style={{ borderTop: "1px solid var(--line)" }}>
                  <td style={{ padding: "12px 16px" }}>
                    <div style={{ fontSize: 13.5, fontWeight: 620, color: "var(--ink)" }}>{s.title}</div>
                    <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>{s.description}</div>
                  </td>
                  <td style={{ padding: "12px 12px", fontSize: 12, color: "var(--muted)" }}>
                    {s.category}
                  </td>
                  <td style={{ padding: "12px 16px", textAlign: "right" }}>
                    {isRecording ? (
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <input
                          type="text"
                          readOnly
                          value={recordedCombo ? formatShortcutDisplay(recordedCombo, isMac) : "Press keys…"}
                          onKeyDown={handleRecordKeyDown}
                          autoFocus
                          style={{
                            padding: "4px 8px",
                            borderRadius: 6,
                            border: "1.5px solid var(--blue)",
                            background: "var(--bg)",
                            fontSize: 12,
                            fontWeight: 700,
                            textAlign: "center",
                            width: 120,
                            outline: "none",
                            color: "var(--blue)",
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => void handleApplyRecorded(s.id)}
                          disabled={!recordedCombo}
                          className="btn btn-blue"
                          style={{ padding: "4px 8px", fontSize: 11.5 }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRecordingId(null);
                            setRecordedCombo("");
                          }}
                          className="btn btn-ghost"
                          style={{ padding: "4px 8px", fontSize: 11.5 }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        <kbd
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: "3px 8px",
                            borderRadius: 6,
                            background: "var(--bg-soft)",
                            border: "1px solid var(--line-2, var(--line))",
                            color: "var(--ink)",
                            fontFamily: "ui-monospace, monospace",
                          }}
                        >
                          {formatShortcutDisplay(activeCombo, isMac)}
                        </kbd>

                        {s.customizable && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecordingId(s.id);
                              setRecordedCombo("");
                              setErr(null);
                            }}
                            title="Edit shortcut"
                            aria-label={`Edit shortcut for ${s.title}`}
                            style={{
                              background: "none",
                              border: "none",
                              padding: 4,
                              cursor: "pointer",
                              color: "var(--muted)",
                            }}
                          >
                            <Edit2 size={13} />
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {msg && (
        <p role="status" style={{ marginTop: 14, fontSize: 13, color: "#0b6e4c", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
          <Check size={14} /> {msg}
        </p>
      )}

      {err && (
        <p role="alert" style={{ marginTop: 14, fontSize: 13, color: "#b3261e", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
          <AlertCircle size={14} /> {err}
        </p>
      )}
    </div>
  );
}
