"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Circle,
  ArrowRight,
  Sparkles,
  RotateCcw,
  User,
  Image as ImageIcon,
  Compass,
  FileCheck2,
  Pin,
  FolderPlus,
  Users,
  Share2,
  Layers,
  FileUp,
  X,
} from "lucide-react";
import type { OnboardingState, OnboardingTask, OnboardingCategory } from "@/lib/onboarding/types";

export function OnboardingView() {
  const [data, setData] = useState<OnboardingState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [celebrationAcknowledged, setCelebrationAcknowledged] = useState(false);

  const fetchState = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/onboarding", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load onboarding progress");
      const json: OnboardingState = await res.json();
      setData(json);
    } catch (err: any) {
      setError(err?.message || "Failed to load onboarding progress");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchState();
  }, []);

  const handleActionClick = (task: OnboardingTask) => {
    if (task.id === "explore_tools" || task.id === "explore_community") {
      fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_explored", taskId: task.id }),
      }).catch(() => {});
    }
  };

  const handleDismissCelebration = () => {
    setCelebrationAcknowledged(true);
    fetch("/api/onboarding", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_celebration_seen" }),
    }).catch(() => {});
  };

  const handleReset = async () => {
    if (!confirm("Are you sure you want to reset your onboarding explore markers? Real account milestones (like operations or collections) will still reflect real state.")) {
      return;
    }
    startTransition(async () => {
      try {
        await fetch("/api/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reset" }),
        });
        await fetchState();
      } catch (err) {
        console.error("Reset failed", err);
      }
    });
  };

  if (loading) {
    return (
      <div className="onboarding-loading" style={{ padding: "48px 0", maxWidth: 840, margin: "0 auto" }}>
        <div style={{ height: 32, width: 260, background: "var(--border)", borderRadius: 6, marginBottom: 12, animation: "pulse 1.5s infinite" }} />
        <div style={{ height: 18, width: 420, background: "var(--border)", borderRadius: 6, marginBottom: 32, animation: "pulse 1.5s infinite" }} />
        <div style={{ height: 120, background: "var(--panel)", borderRadius: 12, border: "1px solid var(--border)", marginBottom: 24 }} />
        <div style={{ height: 300, background: "var(--panel)", borderRadius: 12, border: "1px solid var(--border)" }} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ maxWidth: 840, margin: "0 auto", padding: "48px 0" }}>
        <div className="card" style={{ padding: 32, textAlign: "center" }}>
          <p style={{ color: "var(--danger, #e11d48)", marginBottom: 16 }}>{error || "Could not load onboarding"}</p>
          <button className="btn btn-secondary" onClick={fetchState}>Retry</button>
        </div>
      </div>
    );
  }

  const { percentage, completedCount, totalCount, isComplete, celebrationShown, tasks } = data;

  const categories: Array<{ id: OnboardingCategory; label: string; desc: string }> = [
    { id: "profile", label: "Profile & Identity", desc: "Set up your public creator profile and avatar." },
    { id: "tools", label: "Core Tools & Engine", desc: "Experience FileFlow's client-side browser processing tools." },
    { id: "workspace", label: "Personal Workspace", desc: "Pin favorite utilities and curate project collections." },
    { id: "community", label: "Community & Workflows", desc: "Explore creator pipelines and publish workflows." },
    { id: "sharing", label: "Private File Sharing", desc: "Direct peer-to-peer sharing with expiration controls." },
  ];

  const showCelebration = isComplete && !celebrationShown && !celebrationAcknowledged;

  return (
    <div className="onboarding-page" style={{ maxWidth: 860, margin: "0 auto", padding: "16px 0 64px 0" }}>
      {/* Header */}
      <div style={{ marginBottom: 28, display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0, letterSpacing: "-0.02em" }}>
            Smart Onboarding
          </h1>
          <p style={{ margin: "6px 0 0 0", color: "var(--muted)", fontSize: 14 }}>
            Explore FileFlow&apos;s capabilities and track your progress through key features.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            onClick={handleReset}
            disabled={isPending}
            className="btn btn-secondary btn-sm"
            title="Reset exploration markers"
            style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}
          >
            <RotateCcw size={14} aria-hidden />
            Reset Checklist
          </button>
        </div>
      </div>

      {/* 100% Celebration Banner */}
      {showCelebration && (
        <div
          role="region"
          aria-label="Onboarding completion celebration"
          style={{
            background: "linear-gradient(135deg, rgba(16, 185, 129, 0.12), rgba(59, 130, 246, 0.12))",
            border: "1px solid rgba(16, 185, 129, 0.3)",
            borderRadius: 14,
            padding: "24px 28px",
            marginBottom: 28,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            position: "relative",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: "50%",
                background: "var(--brand, #10b981)",
                color: "#fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 4px 12px rgba(16, 185, 129, 0.3)",
                flexShrink: 0,
              }}
            >
              <Sparkles size={24} aria-hidden />
            </div>
            <div>
              <h3 style={{ margin: "0 0 4px 0", fontSize: 18, fontWeight: 700 }}>
                Congratulations! You&apos;ve completed all onboarding tasks!
              </h3>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: 13.5 }}>
                You are now fully set up to process files privately, curate workflows, and collaborate with your team.
              </p>
            </div>
          </div>
          <button
            onClick={handleDismissCelebration}
            className="btn btn-secondary btn-sm"
            style={{ marginLeft: 16, flexShrink: 0 }}
            aria-label="Dismiss celebration"
          >
            <X size={16} aria-hidden />
            Got it
          </button>
        </div>
      )}

      {/* Progress Card */}
      <div
        className="card"
        style={{
          padding: "24px 28px",
          borderRadius: 14,
          marginBottom: 32,
          background: "var(--panel)",
          border: "1px solid var(--border)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
          <div>
            <span style={{ fontSize: 13, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--brand, #10b981)" }}>
              Checklist Progress
            </span>
            <div style={{ fontSize: 24, fontWeight: 700, marginTop: 2 }}>
              {completedCount} of {totalCount} tasks completed ({percentage}%)
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                padding: "4px 10px",
                borderRadius: 20,
                background: isComplete ? "rgba(16, 185, 129, 0.15)" : "var(--border)",
                color: isComplete ? "var(--brand, #10b981)" : "var(--muted)",
              }}
            >
              {isComplete ? "All Complete ✓" : `${totalCount - completedCount} remaining`}
            </span>
          </div>
        </div>

        {/* Progress bar */}
        <div
          role="progressbar"
          aria-valuenow={percentage}
          aria-valuemin={0}
          aria-valuemax={100}
          style={{
            height: 10,
            borderRadius: 5,
            background: "var(--border)",
            overflow: "hidden",
            position: "relative",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${percentage}%`,
              background: isComplete
                ? "var(--brand, #10b981)"
                : "linear-gradient(90deg, var(--brand, #10b981), #3b82f6)",
              transition: "width 0.4s cubic-bezier(0.4, 0, 0.2, 1)",
              borderRadius: 5,
            }}
          />
        </div>
      </div>

      {/* Grouped Checklist Tasks */}
      <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
        {categories.map((cat) => {
          const categoryTasks = tasks.filter((t) => t.category === cat.id);
          if (categoryTasks.length === 0) return null;
          const catCompleted = categoryTasks.filter((t) => t.completed).length;

          return (
            <div key={cat.id} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <div>
                  <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>{cat.label}</h2>
                  <p style={{ margin: "2px 0 0 0", fontSize: 13, color: "var(--muted)" }}>{cat.desc}</p>
                </div>
                <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 500 }}>
                  {catCompleted} / {categoryTasks.length}
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  background: "var(--panel)",
                  borderRadius: 12,
                  border: "1px solid var(--border)",
                  overflow: "hidden",
                }}
              >
                {categoryTasks.map((task, idx) => (
                  <div
                    key={task.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "16px 20px",
                      borderBottom: idx < categoryTasks.length - 1 ? "1px solid var(--border)" : "none",
                      background: task.completed ? "transparent" : "var(--panel)",
                      transition: "background 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 16, flex: 1, minWidth: 0, paddingRight: 16 }}>
                      <div
                        style={{
                          marginTop: 2,
                          color: task.completed ? "var(--brand, #10b981)" : "var(--muted)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                        aria-label={task.completed ? "Completed" : "Not completed"}
                      >
                        {task.completed ? (
                          <CheckCircle2 size={20} />
                        ) : (
                          <Circle size={20} />
                        )}
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span
                            style={{
                              fontSize: 14.5,
                              fontWeight: 600,
                              textDecoration: task.completed ? "line-through" : "none",
                              color: task.completed ? "var(--muted)" : "var(--ink)",
                            }}
                          >
                            {task.title}
                          </span>
                          {task.isOptional && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: "1px 6px",
                                borderRadius: 4,
                                background: "var(--border)",
                                color: "var(--muted)",
                              }}
                            >
                              Optional
                            </span>
                          )}
                          {task.completed && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: "1px 6px",
                                borderRadius: 4,
                                background: "rgba(16, 185, 129, 0.12)",
                                color: "var(--brand, #10b981)",
                                fontWeight: 600,
                              }}
                            >
                              Done
                            </span>
                          )}
                        </div>
                        <p style={{ margin: "4px 0 0 0", fontSize: 13, color: "var(--muted)", lineHeight: 1.4 }}>
                          {task.description}
                        </p>
                      </div>
                    </div>

                    <div style={{ flexShrink: 0 }}>
                      <Link
                        href={task.destinationUrl}
                        onClick={() => handleActionClick(task)}
                        className={`btn ${task.completed ? "btn-secondary" : "btn-primary"} btn-sm`}
                        style={{
                          fontSize: 12.5,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          textDecoration: "none",
                        }}
                      >
                        {task.actionLabel}
                        <ArrowRight size={13} aria-hidden />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
