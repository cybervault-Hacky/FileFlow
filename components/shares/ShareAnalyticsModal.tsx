"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BarChart2,
  Download,
  Eye,
  Clock,
  AlertTriangle,
  X,
  FileText,
  Calendar,
  CheckCircle2,
  Lock,
} from "lucide-react";
import { formatBytes } from "@/lib/tools";
import type { ShareAnalyticsSummary } from "@/app/api/shares/analytics/route";

interface ShareAnalyticsModalProps {
  initialShareId?: string | null;
  onClose: () => void;
}

export default function ShareAnalyticsModal({ initialShareId, onClose }: ShareAnalyticsModalProps) {
  const [data, setData] = useState<ShareAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<"7d" | "30d" | "all">("30d");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ range });
      if (initialShareId) params.set("shareId", initialShareId);

      const res = await fetch(`/api/shares/analytics?${params.toString()}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error("Failed to load share analytics");
      const json = await res.json();
      setData(json as ShareAnalyticsSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading analytics");
    } finally {
      setLoading(false);
    }
  }, [initialShareId, range]);

  useEffect(() => {
    void load();
  }, [load]);

  // Max count for scaling the chart
  const maxTrend = data?.dailyTrend
    ? Math.max(1, ...data.dailyTrend.map((d) => Math.max(d.views, d.downloads)))
    : 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share Analytics"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(10, 12, 16, 0.65)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px 16px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "min(720px, 100%)",
          maxHeight: "min(640px, 85dvh)",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: 22,
          boxShadow: "0 32px 70px rgba(0,0,0,0.28)",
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
            padding: "18px 24px",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <BarChart2 size={20} style={{ color: "var(--blue)" }} />
            <h2 className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
              File Share Analytics
            </h2>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {/* Range selector */}
            <div style={{ display: "flex", gap: 4, background: "var(--bg-soft)", padding: 3, borderRadius: 10 }}>
              {(["7d", "30d", "all"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: range === r ? 700 : 550,
                    background: range === r ? "var(--surface)" : "transparent",
                    color: range === r ? "var(--ink)" : "var(--muted)",
                    border: "none",
                    cursor: "pointer",
                    boxShadow: range === r ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                  }}
                >
                  {r === "7d" ? "7 Days" : r === "30d" ? "30 Days" : "All Time"}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content body */}
        <div style={{ flex: 1, overflowY: "auto", padding: "22px 24px" }}>
          {loading ? (
            <div style={{ display: "grid", gap: 14 }}>
              <div style={{ height: 90, borderRadius: 16, background: "var(--bg-soft)", animation: "pulse 1.5s infinite" }} />
              <div style={{ height: 160, borderRadius: 16, background: "var(--bg-soft)", animation: "pulse 1.5s infinite" }} />
            </div>
          ) : error ? (
            <div style={{ padding: "40px 20px", textAlign: "center", color: "#b3261e" }}>
              <p style={{ fontSize: 14, fontWeight: 650 }}>{error}</p>
            </div>
          ) : !data || data.sharesBreakdown.length === 0 ? (
            <div style={{ padding: "50px 20px", textAlign: "center", color: "var(--muted)" }}>
              <FileText size={32} style={{ margin: "0 auto 10px", opacity: 0.35 }} />
              <p style={{ margin: 0, fontSize: 15, fontWeight: 650, color: "var(--ink)" }}>No share activity</p>
              <p style={{ margin: "4px 0 0", fontSize: 13 }}>
                You haven’t sent any files yet, or no activity has been recorded in this time frame.
              </p>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 24 }}>
              {/* Metrics cards */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 12 }}>
                <div style={{ padding: "14px 16px", borderRadius: 14, background: "var(--bg-soft)", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--muted)", fontSize: 12, fontWeight: 650 }}>
                    <Eye size={14} style={{ color: "var(--blue)" }} /> Views
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 750, marginTop: 6, color: "var(--ink)" }}>
                    {data.totalViews}
                  </div>
                </div>

                <div style={{ padding: "14px 16px", borderRadius: 14, background: "var(--bg-soft)", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--muted)", fontSize: 12, fontWeight: 650 }}>
                    <Download size={14} style={{ color: "#059669" }} /> Downloads
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 750, marginTop: 6, color: "var(--ink)" }}>
                    {data.totalDownloads}
                  </div>
                </div>

                <div style={{ padding: "14px 16px", borderRadius: 14, background: "var(--bg-soft)", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--muted)", fontSize: 12, fontWeight: 650 }}>
                    <Clock size={14} style={{ color: "#f59e0b" }} /> Expired Attempts
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 750, marginTop: 6, color: "var(--ink)" }}>
                    {data.totalExpiredAttempts}
                  </div>
                </div>

                <div style={{ padding: "14px 16px", borderRadius: 14, background: "var(--bg-soft)", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--muted)", fontSize: 12, fontWeight: 650 }}>
                    <Lock size={14} style={{ color: "#ef4444" }} /> Limit Reached
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 750, marginTop: 6, color: "var(--ink)" }}>
                    {data.totalLimitReached}
                  </div>
                </div>
              </div>

              {/* Lightweight SVG Daily Trend Chart */}
              {data.dailyTrend.length > 0 && (
                <div style={{ padding: "16px 20px", borderRadius: 16, background: "var(--surface)", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 700 }}>Activity Trend</span>
                    <div style={{ display: "flex", gap: 14, fontSize: 12, color: "var(--muted)" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <span style={{ width: 8, height: 8, borderRadius: 2, background: "var(--blue)" }} /> Views
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <span style={{ width: 8, height: 8, borderRadius: 2, background: "#059669" }} /> Downloads
                      </span>
                    </div>
                  </div>

                  <div style={{ height: 110, display: "flex", alignItems: "flex-end", gap: 8, paddingBottom: 4 }}>
                    {data.dailyTrend.map((item) => {
                      const vHeight = Math.max(4, (item.views / maxTrend) * 90);
                      const dHeight = Math.max(4, (item.downloads / maxTrend) * 90);
                      return (
                        <div key={item.date} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                          <div style={{ width: "100%", display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 2, height: 95 }}>
                            <div
                              title={`${item.date}: ${item.views} views`}
                              style={{ width: "42%", height: `${vHeight}px`, background: "var(--blue)", borderRadius: "3px 3px 0 0" }}
                            />
                            <div
                              title={`${item.date}: ${item.downloads} downloads`}
                              style={{ width: "42%", height: `${dHeight}px`, background: "#059669", borderRadius: "3px 3px 0 0" }}
                            />
                          </div>
                          <span style={{ fontSize: 9.5, color: "var(--muted)", whiteSpace: "nowrap" }}>
                            {item.date.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Per-share table */}
              <div>
                <h3 style={{ fontSize: 14.5, fontWeight: 700, margin: "0 0 10px" }}>Sent Shares</h3>
                <div style={{ display: "grid", gap: 8 }}>
                  {data.sharesBreakdown.map((s) => (
                    <div
                      key={s.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "12px 16px",
                        borderRadius: 14,
                        background: "var(--bg-soft)",
                        border: "1px solid var(--line)",
                        fontSize: 13,
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1, paddingRight: 12 }}>
                        <span style={{ display: "block", fontWeight: 650, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {s.filename}
                        </span>
                        <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          {formatBytes(s.sizeBytes)} · Status: <strong>{s.status}</strong>
                        </span>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 16, flexShrink: 0 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--muted)" }}>
                          <Eye size={13} /> {s.views}
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--muted)" }}>
                          <Download size={13} /> {s.downloadCount}{s.maxDownloads ? `/${s.maxDownloads}` : ""}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
