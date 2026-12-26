"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { Command, Search, X, Keyboard, ArrowRight, ExternalLink } from "lucide-react";
import { DEFAULT_SHORTCUTS, formatShortcutDisplay, type ShortcutDefinition } from "@/lib/shortcuts/types";

export default function ShortcutHelpModal() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [isMac, setIsMac] = useState(false);
  const [userShortcuts, setUserShortcuts] = useState<Record<string, string>>({});

  useEffect(() => {
    setIsMac(typeof navigator !== "undefined" && /Mac|iPod|iPhone|iPad/.test(navigator.platform));
  }, []);

  // Listen for open event
  useEffect(() => {
    const handleOpen = () => setOpen(true);
    window.addEventListener("fileflow:open-shortcuts-help", handleOpen);
    return () => window.removeEventListener("fileflow:open-shortcuts-help", handleOpen);
  }, []);

  // Fetch active custom shortcuts when opened
  useEffect(() => {
    if (!open) return;
    fetch("/api/shortcuts", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.shortcuts) setUserShortcuts(data.shortcuts);
      })
      .catch(() => {});
  }, [open]);

  // Handle ESC to close
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // Filter shortcuts
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DEFAULT_SHORTCUTS.filter((s) => {
      if (!q) return true;
      const keyCombo = userShortcuts[s.id] ?? s.defaultKeys;
      return (
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        keyCombo.toLowerCase().includes(q)
      );
    });
  }, [query, userShortcuts]);

  const grouped = useMemo(() => {
    const map = new Map<string, ShortcutDefinition[]>();
    for (const s of filtered) {
      if (!map.has(s.category)) map.set(s.category, []);
      map.get(s.category)!.push(s);
    }
    return Array.from(map.entries());
  }, [filtered]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts Reference"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9998,
        background: "rgba(10, 12, 16, 0.65)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        style={{
          width: "min(680px, 100%)",
          maxHeight: "min(600px, 85dvh)",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: 22,
          boxShadow: "0 32px 70px rgba(0,0,0,0.3)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "18px 22px",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "var(--bg-soft)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--blue)",
              }}
            >
              <Keyboard size={18} />
            </span>
            <div>
              <h2 style={{ fontSize: 16.5, fontWeight: 700, margin: 0, letterSpacing: "-0.015em" }}>
                Keyboard Shortcuts Reference
              </h2>
              <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "2px 0 0" }}>
                Press <kbd style={{ padding: "1px 5px", borderRadius: 4, background: "var(--bg-soft)", border: "1px solid var(--line)", fontSize: 11 }}>?</kbd> or <kbd style={{ padding: "1px 5px", borderRadius: 4, background: "var(--bg-soft)", border: "1px solid var(--line)", fontSize: 11 }}>{isMac ? "⌘/" : "Ctrl+/"}</kbd> anytime to open
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close shortcuts reference"
            style={{
              width: 32,
              height: 32,
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--surface)",
              color: "var(--muted)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Search Input */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "12px 22px",
            borderBottom: "1px solid var(--line)",
            background: "var(--bg-soft)",
          }}
        >
          <Search size={16} style={{ color: "var(--muted)", flexShrink: 0 }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search shortcuts by action or key…"
            aria-label="Search keyboard shortcuts"
            autoFocus
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              outline: "none",
              fontSize: 14,
              color: "var(--ink)",
              fontFamily: "inherit",
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer" }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Shortcuts List */}
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 22px" }}>
          {grouped.length === 0 ? (
            <p style={{ textAlign: "center", color: "var(--muted)", padding: "40px 20px", fontSize: 14 }}>
              No shortcuts found matching &ldquo;{query}&rdquo;.
            </p>
          ) : (
            grouped.map(([category, items]) => (
              <div key={category} style={{ marginBottom: 20 }}>
                <h3
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: "var(--muted)",
                    margin: "0 0 10px",
                  }}
                >
                  {category}
                </h3>
                <div style={{ display: "grid", gap: 8 }}>
                  {items.map((s) => {
                    const combo = userShortcuts[s.id] ?? s.defaultKeys;
                    return (
                      <div
                        key={s.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 16,
                          padding: "10px 14px",
                          borderRadius: 12,
                          background: "var(--surface)",
                          border: "1px solid var(--line)",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 620, color: "var(--ink)" }}>{s.title}</div>
                          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{s.description}</div>
                        </div>

                        <kbd
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: "4px 8px",
                            borderRadius: 6,
                            background: "var(--bg-soft)",
                            border: "1px solid var(--line-2, var(--line))",
                            color: "var(--ink)",
                            fontFamily: "ui-monospace, monospace",
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                          }}
                        >
                          {formatShortcutDisplay(combo, isMac)}
                        </kbd>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 22px",
            borderTop: "1px solid var(--line)",
            background: "var(--bg-soft)",
            fontSize: 12.5,
            color: "var(--muted)",
          }}
        >
          <span>Customize or rebind shortcuts in Settings</span>
          <Link
            href="/app/settings#shortcuts"
            onClick={() => setOpen(false)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontWeight: 650,
              color: "var(--blue)",
              textDecoration: "none",
            }}
          >
            Manage Shortcuts <ArrowRight size={13} />
          </Link>
        </div>
      </div>
    </div>
  );
}
