"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { HardDrive, ArrowRight, ShieldCheck, Zap } from "lucide-react";
import { formatBytes } from "@/lib/tools";
import type { FullUsageSummaryResponse } from "@/lib/usage/types";

export function UsageWidget() {
  const [data, setData] = useState<FullUsageSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/usage/summary?range=today")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: FullUsageSummaryResponse | null) => {
        if (!active) return;
        setData(json);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading || !data) return null;

  const { storage, credits, processing, membership } = data;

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
      }}
      role="region"
      aria-label="Storage and Usage Summary Widget"
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              background: "rgba(59, 130, 246, 0.12)",
              color: "#3b82f6",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <HardDrive size={14} aria-hidden />
          </div>
          <span style={{ fontSize: 14, fontWeight: 650, color: "var(--ink)" }}>
            Storage &amp; Usage
          </span>
        </div>

        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            textTransform: "uppercase",
            padding: "1px 7px",
            borderRadius: 10,
            background: "var(--border)",
            color: "var(--muted)",
          }}
        >
          {membership.tier}
        </span>
      </div>

      {/* Cloud Storage Usage */}
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
          <span style={{ color: "var(--muted)" }}>Cloud Storage</span>
          <span style={{ fontWeight: 600 }}>
            {formatBytes(storage.totalCloudBytes)}
            {storage.limitBytes ? ` / ${formatBytes(storage.limitBytes)}` : " (Unlimited)"}
          </span>
        </div>

        {storage.limitBytes && (
          <div
            role="progressbar"
            aria-valuenow={storage.percentUsed ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{ height: 6, background: "var(--border)", borderRadius: 3, overflow: "hidden" }}
          >
            <div
              style={{
                height: "100%",
                width: `${storage.percentUsed ?? 0}%`,
                background: (storage.percentUsed ?? 0) > 85 ? "var(--danger, #e11d48)" : "#3b82f6",
                borderRadius: 3,
              }}
            />
          </div>
        )}
      </div>

      {/* Operations today / local processing badge */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
        <span style={{ color: "var(--muted)" }}>
          Today: <strong>{processing.totalOperations}</strong> operation{processing.totalOperations === 1 ? "" : "s"}
        </span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            color: "var(--brand, #10b981)",
            fontWeight: 600,
          }}
        >
          <ShieldCheck size={13} aria-hidden />
          0 B local footprint
        </span>
      </div>

      {/* Link to full usage center */}
      <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 4 }}>
        <Link
          href="/app/usage"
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
          Usage center
          <ArrowRight size={13} aria-hidden />
        </Link>
      </div>
    </div>
  );
}
