"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LayoutGrid, Sliders, RotateCcw, Briefcase, ArrowRight, Check, Sparkles } from "lucide-react";
import type { DashboardWidgetConfig } from "@/lib/dashboard/types";
import { DEFAULT_DASHBOARD_LAYOUT, WIDGET_REGISTRY } from "@/lib/dashboard/types";

export default function DashboardWorkspacePreferences() {
  const [layout, setLayout] = useState<DashboardWidgetConfig[]>([...DEFAULT_DASHBOARD_LAYOUT]);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/dashboard/layout", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.layout) setLayout(data.layout);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleResetLayout = async () => {
    if (!window.confirm("Restore default dashboard layout? Your custom widget order and visibility will be reset.")) return;
    setResetting(true);
    setMsg(null);
    try {
      const res = await fetch("/api/dashboard/layout", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.ok) {
        const data = await res.json();
        if (data.layout) setLayout(data.layout);
        setMsg("Default dashboard layout restored.");
      }
    } finally {
      setResetting(false);
    }
  };

  const visibleCount = layout.filter((w) => w.visible).length;

  return (
    <div
      id="dashboard-prefs"
      style={{
        marginTop: 22,
        background: "var(--surface)",
        border: "1px solid var(--line)",
        borderRadius: 24,
        padding: 26,
        scrollMarginTop: 90,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
        <LayoutGrid size={18} style={{ color: "var(--blue)" }} />
        <h2 style={{ fontSize: 16.5, fontWeight: 700, margin: 0, letterSpacing: "-0.015em" }}>
          Dashboard & Personal Workspace
        </h2>
      </div>
      <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, margin: "0 0 18px" }}>
        Configure your default workspace layout, manage dashboard widget visibility, or reset arrangements across all your devices.
      </p>

      {/* Overview Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: 14 }}>
        {/* Active widgets card */}
        <div style={{ padding: "16px 18px", borderRadius: 16, background: "var(--bg-soft)", border: "1px solid var(--line)" }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Active Dashboard Widgets
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6, color: "var(--ink)" }}>
            {loading ? "…" : `${visibleCount} of ${layout.length} enabled`}
          </div>
          <p style={{ fontSize: 12, color: "var(--muted)", margin: "4px 0 0" }}>
            Custom widget sizes, ordering, and visibility are synced to your account.
          </p>

          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <Link
              href="/app"
              onClick={() => {
                setTimeout(() => window.dispatchEvent(new CustomEvent("fileflow:customize-dashboard")), 150);
              }}
              className="btn btn-dark"
              style={{ padding: "6px 14px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <Sliders size={13} /> Edit Layout
            </Link>
            <button
              type="button"
              onClick={handleResetLayout}
              disabled={resetting}
              className="btn btn-ghost"
              style={{ padding: "6px 12px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <RotateCcw size={12} /> {resetting ? "Resetting…" : "Reset Defaults"}
            </button>
          </div>
        </div>

        {/* Personal Workspace shortcut card */}
        <div style={{ padding: "16px 18px", borderRadius: 16, background: "var(--bg-soft)", border: "1px solid var(--line)", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Personal Workspace Hub
            </div>
            <div style={{ fontSize: 18, fontWeight: 750, marginTop: 6, color: "var(--ink)" }}>
              My Workspace
            </div>
            <p style={{ fontSize: 12, color: "var(--muted)", margin: "4px 0 0" }}>
              Pin your favorite browser-native tools and group them into custom project sections.
            </p>
          </div>

          <div style={{ marginTop: 14 }}>
            <Link
              href="/app/workspace"
              className="btn btn-blue"
              style={{ padding: "6px 16px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <Briefcase size={13} /> Open Workspace <ArrowRight size={12} />
            </Link>
          </div>
        </div>
      </div>

      {msg && (
        <p role="status" style={{ marginTop: 14, fontSize: 13, color: "#0b6e4c", fontWeight: 600 }}>
          {msg}
        </p>
      )}
    </div>
  );
}
