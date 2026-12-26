"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Sparkles, HardDrive, ArrowRight, RotateCcw } from "lucide-react";
import type { OnboardingState } from "@/lib/onboarding/types";
import { formatBytes } from "@/lib/tools";

export default function OnboardingUsageSection() {
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null);
  const [usage, setUsage] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const loadData = async () => {
    try {
      setLoading(true);
      const [onbRes, useRes] = await Promise.all([
        fetch("/api/onboarding", { cache: "no-store" }),
        fetch("/api/usage/summary?range=today", { cache: "no-store" }),
      ]);
      if (onbRes.ok) {
        setOnboarding(await onbRes.json());
      }
      if (useRes.ok) {
        setUsage(await useRes.json());
      }
    } catch {
      // safe fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggleDismissed = async () => {
    if (!onboarding) return;
    const willDismiss = !onboarding.isDismissed;
    // Optimistic
    setOnboarding({
      ...onboarding,
      isDismissed: willDismiss,
    });

    try {
      await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: willDismiss ? "dismiss" : "reopen" }),
      });
    } catch {
      loadData();
    }
  };

  const handleResetChecklist = async () => {
    if (!window.confirm("Reset onboarding checklist exploration markers? Account milestone records will remain.")) return;
    startTransition(async () => {
      try {
        await fetch("/api/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reset" }),
        });
        await loadData();
      } catch {
        // error handling
      }
    });
  };

  return (
    <div
      id="onboarding-usage-prefs"
      style={{
        marginTop: 22,
        background: "var(--surface)",
        border: "1px solid var(--line)",
        borderRadius: 24,
        padding: 26,
        scrollMarginTop: 90,
      }}
    >
      {/* Onboarding Checklist section */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Sparkles size={18} style={{ color: "var(--brand, #10b981)" }} />
          <h2 style={{ fontSize: 16.5, fontWeight: 700, margin: 0, letterSpacing: "-0.015em" }}>
            Smart Onboarding &amp; Checklist
          </h2>
        </div>
        {onboarding && (
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>
            {onboarding.completedCount} of {onboarding.totalCount} completed ({onboarding.percentage}%)
          </span>
        )}
      </div>

      <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "0 0 16px 0", lineHeight: 1.5 }}>
        Track your setup progress and discover core FileFlow tools. You can show or hide the dashboard checklist widget anytime.
      </p>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "14px 18px",
          borderRadius: 14,
          background: "var(--bg-soft)",
          marginBottom: 16,
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>Show checklist on Dashboard</div>
          <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
            Display getting-started widget with next recommended steps
          </div>
        </div>

        <button
          role="switch"
          aria-checked={!onboarding?.isDismissed}
          aria-label="Show onboarding checklist on Dashboard"
          onClick={handleToggleDismissed}
          disabled={loading || !onboarding}
          style={{
            width: 48,
            height: 28,
            borderRadius: 999,
            background: !onboarding?.isDismissed ? "var(--brand, #10b981)" : "var(--line-2)",
            position: "relative",
            flexShrink: 0,
            border: "none",
            cursor: "pointer",
            transition: "background .2s",
          }}
        >
          <span
            style={{
              position: "absolute",
              top: 3,
              left: !onboarding?.isDismissed ? 23 : 3,
              width: 22,
              height: 22,
              borderRadius: 999,
              background: "#fff",
              boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
              transition: "left .2s",
            }}
          />
        </button>
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 28 }}>
        <Link
          href="/app/onboarding"
          className="btn btn-secondary btn-sm"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, textDecoration: "none" }}
        >
          Open Onboarding Checklist
          <ArrowRight size={13} aria-hidden />
        </Link>
        <button
          type="button"
          onClick={handleResetChecklist}
          disabled={isPending || loading}
          className="btn btn-ghost btn-sm"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}
        >
          <RotateCcw size={13} aria-hidden />
          Reset Checklist
        </button>
      </div>

      {/* Storage & Usage Section */}
      <div style={{ borderTop: "1px solid var(--line)", paddingTop: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <HardDrive size={18} style={{ color: "#3b82f6" }} />
            <h2 style={{ fontSize: 16.5, fontWeight: 700, margin: 0, letterSpacing: "-0.015em" }}>
              Storage &amp; Usage Center
            </h2>
          </div>
          {usage && (
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>
              {formatBytes(usage.storage.totalCloudBytes)} used
              {usage.storage.limitBytes ? ` of ${formatBytes(usage.storage.limitBytes)}` : " (Unlimited)"}
            </span>
          )}
        </div>

        <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "0 0 16px 0", lineHeight: 1.5 }}>
          View cloud storage breakdown across shared files and community assets, plus daily operation limits and credits.
        </p>

        <Link
          href="/app/usage"
          className="btn btn-secondary btn-sm"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, textDecoration: "none" }}
        >
          Manage Storage &amp; Usage
          <ArrowRight size={13} aria-hidden />
        </Link>
      </div>
    </div>
  );
}
