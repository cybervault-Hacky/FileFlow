"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Search,
  Layers,
  Share2,
  Globe,
  User,
  Shield,
  Trash2,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  Filter,
} from "lucide-react";
import type { ActivityTimelineItem } from "@/app/api/activity/route";

const CATEGORIES = [
  { key: "all", label: "All Activity", icon: Activity },
  { key: "processing", label: "Files & Processing", icon: Layers },
  { key: "sharing", label: "Sharing", icon: Share2 },
  { key: "community", label: "Community & Workflows", icon: Globe },
  { key: "account", label: "Account & Security", icon: Shield },
];

export default function ActivityTimelineView() {
  const [items, setItems] = useState<ActivityTimelineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const PAGE_SIZE = 25;

  const loadActivities = useCallback(
    async (resetOffset = false) => {
      setLoading(true);
      setError(null);
      const currentOffset = resetOffset ? 0 : offset;

      try {
        const params = new URLSearchParams({
          category: activeCategory,
          limit: String(PAGE_SIZE),
          offset: String(currentOffset),
        });
        if (searchQuery.trim()) params.set("search", searchQuery.trim());

        const res = await fetch(`/api/activity?${params.toString()}`, { credentials: "same-origin" });
        if (!res.ok) throw new Error("Failed to load activity timeline");
        const data = await res.json();

        const list = (data.activities ?? []) as ActivityTimelineItem[];
        setItems((prev) => (resetOffset ? list : [...prev, ...list]));
        setHasMore(Boolean(data.hasMore));
        if (resetOffset) setOffset(0);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error loading activities");
      } finally {
        setLoading(false);
      }
    },
    [activeCategory, searchQuery, offset]
  );

  useEffect(() => {
    void loadActivities(true);
  }, [activeCategory, searchQuery]);

  // Delete/clear individual activity record
  const deleteRecord = async (id: string) => {
    try {
      await fetch("/api/activity", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch {
      /* ignore */
    }
  };

  // Group activities by groupLabel (Today, Yesterday, This Week, This Month, Earlier)
  const grouped = items.reduce<Record<string, ActivityTimelineItem[]>>((acc, item) => {
    const group = item.groupLabel;
    if (!acc[group]) acc[group] = [];
    acc[group].push(item);
    return acc;
  }, {});

  const groupOrder = ["Today", "Yesterday", "This Week", "This Month", "Earlier"];

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "processing":
        return Layers;
      case "sharing":
        return Share2;
      case "community":
        return Globe;
      case "security":
        return Shield;
      default:
        return User;
    }
  };

  const getCategoryAccent = (category: string) => {
    switch (category) {
      case "processing":
        return "#245bff";
      case "sharing":
        return "#0e9f6e";
      case "community":
        return "#8e4ec6";
      case "security":
        return "#ef4444";
      default:
        return "#f59e0b";
    }
  };

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "28px 20px 80px" }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <h1 className="font-display" style={{ fontSize: 28, fontWeight: 720, margin: 0, letterSpacing: "-0.02em" }}>
          Unified Activity Timeline
        </h1>
        <p style={{ margin: "4px 0 0", fontSize: 14.5, color: "var(--muted)" }}>
          A consolidated chronological record of your file operations, sharing events, community publications, and account milestones.
        </p>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
          paddingBottom: 16,
          borderBottom: "1px solid var(--line)",
          marginBottom: 26,
        }}
      >
        {/* Categories Rail */}
        <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = activeCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setActiveCategory(cat.key)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "7px 15px",
                  borderRadius: 999,
                  fontSize: 13,
                  fontWeight: active ? 650 : 550,
                  background: active ? "var(--ink)" : "var(--surface)",
                  color: active ? "var(--surface)" : "var(--ink-2)",
                  border: `1px solid ${active ? "var(--ink)" : "var(--line)"}`,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "all 0.15s ease",
                }}
              >
                <Icon size={14} />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Search Input */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "7px 12px",
            borderRadius: 12,
            background: "var(--surface)",
            border: "1px solid var(--line)",
          }}
        >
          <Search size={15} style={{ color: "var(--muted)" }} />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search timeline…"
            aria-label="Search activity timeline"
            style={{
              background: "transparent",
              border: "none",
              outline: "none",
              fontSize: 13.5,
              color: "var(--ink)",
              width: 150,
            }}
          />
        </div>
      </div>

      {/* Timeline Content */}
      {loading && items.length === 0 ? (
        <div style={{ display: "grid", gap: 14 }}>
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              style={{
                height: 80,
                borderRadius: 16,
                background: "var(--surface)",
                border: "1px solid var(--line)",
                animation: "pulse 1.5s infinite",
              }}
            />
          ))}
        </div>
      ) : error ? (
        <div style={{ padding: "40px 20px", textAlign: "center", color: "#b3261e" }}>
          <p style={{ fontSize: 14.5, fontWeight: 650 }}>{error}</p>
          <button type="button" onClick={() => void loadActivities(true)} className="btn btn-ghost" style={{ marginTop: 10 }}>
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div
          style={{
            padding: "60px 20px",
            textAlign: "center",
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: 20,
            color: "var(--muted)",
          }}
        >
          <Clock size={32} style={{ margin: "0 auto 12px", opacity: 0.35 }} />
          <h2 style={{ fontSize: 17, fontWeight: 680, color: "var(--ink)", margin: 0 }}>No activity records</h2>
          <p style={{ fontSize: 13.5, margin: "6px auto 16px", maxWidth: 400, lineHeight: 1.55 }}>
            {searchQuery ? `No results matching “${searchQuery}”.` : "When you process files, create shares, or publish workflows, your genuine activity will be indexed here."}
          </p>
          <Link href="/app#tools" className="btn btn-dark" style={{ fontSize: 13.5, padding: "10px 18px" }}>
            Start with a Tool
          </Link>
        </div>
      ) : (
        <div style={{ position: "relative" }}>
          {groupOrder.map((group) => {
            const groupItems = grouped[group];
            if (!groupItems || groupItems.length === 0) return null;

            return (
              <div key={group} style={{ marginBottom: 32 }}>
                {/* Date Group Header */}
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "4px 12px",
                    borderRadius: 999,
                    background: "var(--bg-soft)",
                    border: "1px solid var(--line)",
                    fontSize: 12,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    color: "var(--ink-2)",
                    marginBottom: 16,
                  }}
                >
                  <Clock size={12} /> {group}
                </div>

                {/* Items in this date group */}
                <div style={{ display: "grid", gap: 12, position: "relative", paddingLeft: 22 }}>
                  {/* Vertical Timeline Guide Bar */}
                  <div
                    style={{
                      position: "absolute",
                      left: 7,
                      top: 10,
                      bottom: 10,
                      width: 2,
                      background: "var(--line)",
                      borderRadius: 2,
                    }}
                  />

                  {groupItems.map((item) => {
                    const Icon = getCategoryIcon(item.category);
                    const accent = getCategoryAccent(item.category);

                    return (
                      <div
                        key={item.id}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 14,
                          padding: "14px 18px",
                          borderRadius: 16,
                          background: "var(--surface)",
                          border: "1px solid var(--line)",
                          position: "relative",
                        }}
                      >
                        {/* Dot on vertical timeline */}
                        <div
                          style={{
                            position: "absolute",
                            left: -19,
                            top: 22,
                            width: 10,
                            height: 10,
                            borderRadius: 999,
                            background: accent,
                            border: "2px solid var(--surface)",
                          }}
                        />

                        {/* Category Icon Node */}
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            background: "var(--bg-soft)",
                            border: "1px solid var(--line)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: accent,
                            flexShrink: 0,
                          }}
                        >
                          <Icon size={17} />
                        </div>

                        {/* Details */}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span style={{ fontSize: 14.5, fontWeight: 680, color: "var(--ink)" }}>
                              {item.title}
                            </span>

                            {/* Status badge */}
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                textTransform: "uppercase",
                                padding: "1px 6px",
                                borderRadius: 6,
                                background:
                                  item.status === "completed"
                                    ? "#ecfdf5"
                                    : item.status === "failed"
                                    ? "#fef2f2"
                                    : "var(--bg-soft)",
                                color:
                                  item.status === "completed"
                                    ? "#047857"
                                    : item.status === "failed"
                                    ? "#b91c1c"
                                    : "var(--muted)",
                              }}
                            >
                              {item.status}
                            </span>
                          </div>

                          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
                            {item.description}
                          </p>

                          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
                            <span style={{ fontSize: 11.5, color: "var(--faint)" }}>{item.dateLabel}</span>

                            {item.link && (
                              <Link
                                href={item.link}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  fontSize: 12,
                                  fontWeight: 650,
                                  color: "var(--blue)",
                                  textDecoration: "none",
                                }}
                              >
                                View <ArrowRight size={12} />
                              </Link>
                            )}
                          </div>
                        </div>

                        {/* Actions */}
                        {item.canDelete && (
                          <button
                            type="button"
                            onClick={() => void deleteRecord(item.id)}
                            title="Clear record"
                            aria-label="Clear record"
                            style={{
                              background: "none",
                              border: "none",
                              padding: 6,
                              cursor: "pointer",
                              color: "var(--muted)",
                              flexShrink: 0,
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {hasMore && (
            <div style={{ textAlign: "center", marginTop: 20 }}>
              <button
                type="button"
                onClick={() => {
                  setOffset((prev) => prev + PAGE_SIZE);
                  void loadActivities(false);
                }}
                disabled={loading}
                className="btn btn-ghost"
                style={{ fontSize: 13.5, padding: "10px 22px" }}
              >
                {loading ? "Loading…" : "Load older activities"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
