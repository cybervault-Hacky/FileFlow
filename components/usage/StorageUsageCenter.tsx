"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  HardDrive,
  Coins,
  BarChart3,
  Share2,
  Sparkles,
  ShieldCheck,
  RotateCw,
  ArrowRight,
  TrendingUp,
  Clock,
  Layers,
  ArrowUpRight,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { formatBytes } from "@/lib/tools";
import type { FullUsageSummaryResponse, UsageTimeRange } from "@/lib/usage/types";

export function StorageUsageCenter() {
  const [range, setRange] = useState<UsageTimeRange>("30d");
  const [data, setData] = useState<FullUsageSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchUsage = async (selectedRange: UsageTimeRange) => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/usage/summary?range=${selectedRange}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load storage & usage data");
      const json: FullUsageSummaryResponse = await res.json();
      setData(json);
    } catch (err: any) {
      setError(err?.message || "Failed to load usage summary");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsage(range);
  }, [range]);

  if (loading && !data) {
    return (
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "32px 0" }}>
        <div style={{ height: 32, width: 280, background: "var(--border)", borderRadius: 6, marginBottom: 12, animation: "pulse 1.5s infinite" }} />
        <div style={{ height: 18, width: 420, background: "var(--border)", borderRadius: 6, marginBottom: 32, animation: "pulse 1.5s infinite" }} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 20, marginBottom: 24 }}>
          <div style={{ height: 160, background: "var(--panel)", borderRadius: 12, border: "1px solid var(--border)" }} />
          <div style={{ height: 160, background: "var(--panel)", borderRadius: 12, border: "1px solid var(--border)" }} />
          <div style={{ height: 160, background: "var(--panel)", borderRadius: 12, border: "1px solid var(--border)" }} />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "48px 0" }}>
        <div className="card" style={{ padding: 32, textAlign: "center" }}>
          <p style={{ color: "var(--danger, #e11d48)", marginBottom: 16 }}>{error || "Could not load usage data"}</p>
          <button className="btn btn-secondary" onClick={() => fetchUsage(range)}>Retry</button>
        </div>
      </div>
    );
  }

  const { storage, membership, credits, processing, sharing } = data;

  const getTierBadgeColor = (tier: string) => {
    switch (tier) {
      case "developer": return { bg: "rgba(168, 85, 247, 0.15)", text: "#a855f7", border: "rgba(168, 85, 247, 0.3)" };
      case "team": return { bg: "rgba(59, 130, 246, 0.15)", text: "#3b82f6", border: "rgba(59, 130, 246, 0.3)" };
      case "pro": return { bg: "rgba(16, 185, 129, 0.15)", text: "var(--brand, #10b981)", border: "rgba(16, 185, 129, 0.3)" };
      default: return { bg: "var(--border)", text: "var(--muted)", border: "var(--border)" };
    }
  };

  const tierColors = getTierBadgeColor(membership.tier);
  const successRate = processing.totalOperations > 0
    ? Math.round((processing.completedOperations / processing.totalOperations) * 100)
    : 100;

  return (
    <div className="usage-center-page" style={{ maxWidth: 960, margin: "0 auto", padding: "16px 0 64px 0" }}>
      {/* Header */}
      <div style={{ marginBottom: 28, display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0, letterSpacing: "-0.02em" }}>
            Storage &amp; Usage Center
          </h1>
          <p style={{ margin: "6px 0 0 0", color: "var(--muted)", fontSize: 14 }}>
            Monitor storage consumption, daily operation allowances, and browser-local processing metrics.
          </p>
        </div>

        {/* Time-range toggle */}
        <div style={{ display: "inline-flex", background: "var(--subtle)", padding: 3, borderRadius: 8, border: "1px solid var(--border)" }}>
          {(["today", "7d", "30d", "all"] as UsageTimeRange[]).map((r) => {
            const labels: Record<UsageTimeRange, string> = { today: "Today", "7d": "7 Days", "30d": "30 Days", all: "All Time" };
            const isSelected = range === r;
            return (
              <button
                key={r}
                onClick={() => setRange(r)}
                style={{
                  border: "none",
                  background: isSelected ? "var(--panel)" : "transparent",
                  color: isSelected ? "var(--ink)" : "var(--muted)",
                  fontWeight: isSelected ? 650 : 500,
                  fontSize: 12.5,
                  padding: "5px 12px",
                  borderRadius: 6,
                  cursor: "pointer",
                  boxShadow: isSelected ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                  transition: "all 0.15s ease",
                }}
              >
                {labels[r]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Top 3 Metric Summary Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginBottom: 28 }}>
        {/* Membership & Plan Status */}
        <div className="card" style={{ padding: "20px 22px", borderRadius: 12, background: "var(--panel)", border: "1px solid var(--border)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Active Membership
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 12,
                background: tierColors.bg,
                color: tierColors.text,
                border: `1px solid ${tierColors.border}`,
                textTransform: "uppercase",
              }}
            >
              {membership.tier}
            </span>
          </div>
          <div style={{ fontSize: 20, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>
            {membership.title}
          </div>
          <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14 }}>
            {membership.periodEnd ? `Renews on ${new Date(membership.periodEnd).toLocaleDateString()}` : "Standard tier access"}
          </div>
          {membership.tier === "free" && (
            <Link
              href="/app/checkout"
              className="btn btn-primary btn-sm"
              style={{ width: "100%", textAlign: "center", justifyContent: "center", display: "inline-flex", gap: 6, fontSize: 12.5 }}
            >
              Upgrade to Pro
              <ArrowRight size={13} aria-hidden />
            </Link>
          )}
        </div>

        {/* Cloud Storage Usage */}
        <div className="card" style={{ padding: "20px 22px", borderRadius: 12, background: "var(--panel)", border: "1px solid var(--border)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Cloud Storage Used
            </span>
            <HardDrive size={18} color="var(--brand, #10b981)" aria-hidden />
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>
            {formatBytes(storage.totalCloudBytes)}
            <span style={{ fontSize: 14, fontWeight: 500, color: "var(--muted)", marginLeft: 6 }}>
              / {storage.limitBytes ? formatBytes(storage.limitBytes) : "Unlimited"}
            </span>
          </div>
          {storage.limitBytes ? (
            <div style={{ marginTop: 10 }}>
              <div
                role="progressbar"
                aria-valuenow={storage.percentUsed ?? 0}
                aria-valuemin={0}
                aria-valuemax={100}
                style={{ height: 6, background: "var(--border)", borderRadius: 3, overflow: "hidden", marginBottom: 6 }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${storage.percentUsed ?? 0}%`,
                    background: (storage.percentUsed ?? 0) > 85 ? "var(--danger, #e11d48)" : "var(--brand, #10b981)",
                    borderRadius: 3,
                  }}
                />
              </div>
              <span style={{ fontSize: 12, color: "var(--muted)" }}>{storage.percentUsed ?? 0}% of quota used</span>
            </div>
          ) : (
            <div style={{ fontSize: 12, color: "var(--brand, #10b981)", fontWeight: 500, marginTop: 10 }}>
              Unlimited cloud capacity enabled
            </div>
          )}
        </div>

        {/* Daily Operations / Credits */}
        <div className="card" style={{ padding: "20px 22px", borderRadius: 12, background: "var(--panel)", border: "1px solid var(--border)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Daily Allowance &amp; Credits
            </span>
            <Coins size={18} color="#f59e0b" aria-hidden />
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>
            {membership.tier === "free" ? `${credits.dailyRemaining} remaining` : "Unlimited Operations"}
          </div>
          <div style={{ fontSize: 13, color: "var(--muted)", display: "flex", justifyContent: "space-between", marginTop: 8 }}>
            <span>Consumed today: <strong>{credits.dailyConsumedToday}</strong></span>
            {credits.bonusBalance > 0 && <span>Bonus balance: <strong>+{credits.bonusBalance}</strong></span>}
          </div>
        </div>
      </div>

      {/* Storage Breakdown Section */}
      <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)", marginBottom: 28 }}>
        <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 6px 0" }}>Storage Breakdown</h2>
        <p style={{ margin: "0 0 20px 0", fontSize: 13, color: "var(--muted)" }}>
          Detailed attribution of cloud storage and client-side processing footprints.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
          {storage.categories.map((cat) => (
            <div
              key={cat.id}
              style={{
                padding: "16px 18px",
                borderRadius: 10,
                background: "var(--subtle)",
                border: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>{cat.label}</span>
                <span
                  style={{
                    fontSize: 10.5,
                    padding: "1px 6px",
                    borderRadius: 4,
                    background: cat.isCloud ? "rgba(59, 130, 246, 0.12)" : "rgba(16, 185, 129, 0.12)",
                    color: cat.isCloud ? "#3b82f6" : "var(--brand, #10b981)",
                    fontWeight: 600,
                  }}
                >
                  {cat.isCloud ? "Cloud" : "0 B Local"}
                </span>
              </div>
              <div style={{ fontSize: 18, fontWeight: 700, color: "var(--ink)" }}>
                {formatBytes(cat.bytes)}
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>
                {cat.count} {cat.id === "shares" ? "share link(s)" : cat.id === "local" ? "local operation(s)" : "asset(s)"}
              </div>
              <p style={{ margin: "6px 0 0 0", fontSize: 11.5, color: "var(--muted)", lineHeight: 1.4 }}>
                {cat.description}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Processing Statistics & Local Transformations */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 20, marginBottom: 28 }}>
        {/* Processing Stats */}
        <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Processing Activity</h2>
            <BarChart3 size={18} color="var(--muted)" aria-hidden />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 20 }}>
            <div style={{ padding: "12px 14px", borderRadius: 8, background: "var(--subtle)" }}>
              <div style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500 }}>Total Operations</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>{processing.totalOperations}</div>
            </div>
            <div style={{ padding: "12px 14px", borderRadius: 8, background: "var(--subtle)" }}>
              <div style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500 }}>Data Transformed</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>{formatBytes(processing.totalBytesTransformed)}</div>
            </div>
            <div style={{ padding: "12px 14px", borderRadius: 8, background: "var(--subtle)" }}>
              <div style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500 }}>Success Rate</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2, color: "var(--brand, #10b981)" }}>{successRate}%</div>
            </div>
            <div style={{ padding: "12px 14px", borderRadius: 8, background: "var(--subtle)" }}>
              <div style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500 }}>Failed Operations</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2, color: processing.failedOperations > 0 ? "var(--danger, #e11d48)" : "var(--muted)" }}>
                {processing.failedOperations}
              </div>
            </div>
          </div>

          <h3 style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)", margin: "0 0 10px 0", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Top Tools Used
          </h3>
          {processing.topTools.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {processing.topTools.map((tool) => (
                <Link
                  key={tool.slug}
                  href={`/app/tools/${tool.slug}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "8px 12px",
                    borderRadius: 6,
                    background: "var(--subtle)",
                    textDecoration: "none",
                    color: "inherit",
                    fontSize: 13,
                  }}
                >
                  <span style={{ fontWeight: 550 }}>{tool.title}</span>
                  <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>{tool.count} run{tool.count === 1 ? "" : "s"}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 13, color: "var(--muted)", fontStyle: "italic" }}>
              No operations recorded in this timeframe.
            </div>
          )}
        </div>

        {/* Sharing Analytics & Transfer Stats */}
        <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Sharing Analytics</h2>
            <Share2 size={18} color="var(--muted)" aria-hidden />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 20 }}>
            <div style={{ padding: "12px 14px", borderRadius: 8, background: "var(--subtle)" }}>
              <div style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500 }}>Active Shares</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>{sharing.activeSharesCount}</div>
            </div>
            <div style={{ padding: "12px 14px", borderRadius: 8, background: "var(--subtle)" }}>
              <div style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500 }}>Recipient Downloads</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>{sharing.totalRecipientDownloads}</div>
            </div>
            <div style={{ padding: "12px 14px", borderRadius: 8, background: "var(--subtle)" }}>
              <div style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500 }}>Share Views</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>{sharing.totalViews}</div>
            </div>
            <div style={{ padding: "12px 14px", borderRadius: 8, background: "var(--subtle)" }}>
              <div style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500 }}>Shared Storage</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>{formatBytes(sharing.totalSharedBytes)}</div>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 12, borderTop: "1px solid var(--border)" }}>
            <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
              {sharing.expiredSharesCount} expired · {sharing.revokedSharesCount} revoked
            </span>
            <Link
              href="/app/chat"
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
              Manage shares
              <ArrowRight size={13} aria-hidden />
            </Link>
          </div>
        </div>
      </div>

      {/* Credit Ledger / Recent Transactions */}
      {credits.recentTransactions.length > 0 && (
        <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 12px 0" }}>Recent Credit Transactions</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {credits.recentTransactions.slice(0, 5).map((tx) => (
              <div
                key={tx.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "10px 14px",
                  borderRadius: 8,
                  background: "var(--subtle)",
                  fontSize: 13,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    style={{
                      fontWeight: 700,
                      color: tx.delta >= 0 ? "var(--brand, #10b981)" : "var(--muted)",
                    }}
                  >
                    {tx.delta > 0 ? `+${tx.delta}` : tx.delta}
                  </span>
                  <span style={{ fontWeight: 550 }}>{tx.reason}</span>
                  {tx.toolType && (
                    <span style={{ fontSize: 11, padding: "1px 6px", borderRadius: 4, background: "var(--border)", color: "var(--muted)" }}>
                      {tx.toolType}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  {new Date(tx.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
