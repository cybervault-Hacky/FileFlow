"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Circle, ArrowRight, X, Sparkles, ChevronRight } from "lucide-react";
import type { OnboardingState } from "@/lib/onboarding/types";

interface OnboardingWidgetProps {
  forceShow?: boolean;
}

export function OnboardingWidget({ forceShow = false }: OnboardingWidgetProps) {
  const [data, setData] = useState<OnboardingState | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/onboarding")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: OnboardingState | null) => {
        if (!active) return;
        setData(json);
        if (json?.isDismissed && !forceShow) {
          setDismissed(true);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [forceShow]);

  const handleDismiss = async () => {
    setDismissed(true);
    try {
      await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dismiss" }),
      });
    } catch {
      // non-critical
    }
  };

  if (loading || !data) return null;
  if (dismissed && !forceShow) return null;

  const { percentage, completedCount, totalCount, isComplete, tasks } = data;
  const pendingTasks = tasks.filter((t) => !t.completed).slice(0, 3);

  return (
    <div
      className="card"
      style={{
        padding: "18px 20px",
        borderRadius: 12,
        background: "var(--panel)",
        border: "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        gap: 14,
        position: "relative",
      }}
      role="region"
      aria-label="Getting Started Onboarding Widget"
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              background: "rgba(16, 185, 129, 0.12)",
              color: "var(--brand, #10b981)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Sparkles size={14} aria-hidden />
          </div>
          <span style={{ fontSize: 14, fontWeight: 650, color: "var(--ink)" }}>
            Getting Started
          </span>
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "var(--muted)",
              background: "var(--border)",
              padding: "1px 7px",
              borderRadius: 10,
            }}
          >
            {completedCount}/{totalCount} ({percentage}%)
          </span>
        </div>

        <button
          onClick={handleDismiss}
          className="btn-ghost"
          style={{
            background: "transparent",
            border: "none",
            color: "var(--muted)",
            cursor: "pointer",
            padding: 4,
            display: "inline-flex",
            alignItems: "center",
            borderRadius: 4,
          }}
          title="Hide checklist from dashboard (re-enable in Settings)"
          aria-label="Hide checklist from dashboard"
        >
          <X size={15} />
        </button>
      </div>

      {/* Progress Bar */}
      <div
        role="progressbar"
        aria-valuenow={percentage}
        aria-valuemin={0}
        aria-valuemax={100}
        style={{
          height: 6,
          background: "var(--border)",
          borderRadius: 3,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${percentage}%`,
            background: isComplete
              ? "var(--brand, #10b981)"
              : "linear-gradient(90deg, var(--brand, #10b981), #3b82f6)",
            transition: "width 0.3s ease",
            borderRadius: 3,
          }}
        />
      </div>

      {/* Next pending tasks */}
      {pendingTasks.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {pendingTasks.map((task) => (
            <Link
              key={task.id}
              href={task.destinationUrl}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "8px 12px",
                borderRadius: 8,
                background: "var(--subtle)",
                textDecoration: "none",
                color: "inherit",
                fontSize: 13,
                transition: "background 0.15s ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <Circle size={15} color="var(--muted)" style={{ flexShrink: 0 }} />
                <span style={{ fontWeight: 550, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {task.title}
                </span>
              </div>
              <ChevronRight size={14} color="var(--muted)" style={{ flexShrink: 0 }} />
            </Link>
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--brand, #10b981)", fontSize: 13, fontWeight: 500 }}>
          <CheckCircle2 size={16} />
          <span>All onboarding milestones completed!</span>
        </div>
      )}

      {/* Footer link */}
      <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 4 }}>
        <Link
          href="/app/onboarding"
          style={{
            fontSize: 12.5,
            fontWeight: 600,
            color: "var(--brand, #10b981)",
            textDecoration: "none",
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          View all tasks
          <ArrowRight size={13} aria-hidden />
        </Link>
      </div>
    </div>
  );
}
