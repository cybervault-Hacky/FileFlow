"use client";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Crop,
  CreditCard,
  Eraser,
  FileArchive,
  FileImage,
  FilePen,
  FileSearch,
  FileText,
  FolderSync,
  Layers,
  Minimize2,
  Plus,
  RefreshCw,
  Scaling,
  Scissors,
  ScanText,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Video,
  Workflow,
  Zap,
  Bookmark,
  Sliders,
} from "lucide-react";
import DashboardCustomizer from "@/components/dashboard/DashboardCustomizer";
import DashboardWidgets from "@/components/dashboard/DashboardWidgets";
import {
  DEFAULT_DASHBOARD_LAYOUT,
  type DashboardWidgetConfig,
  type DashboardWidgetId,
} from "@/lib/dashboard/types";
import type { ShareAnalyticsSummary } from "@/app/api/shares/analytics/route";
import { toolBySlug } from "@/lib/tools";
import UploadZone from "../landing/UploadZone";
import UsageCard from "@/components/dashboard/UsageCard";
import FriendsShortcutCard from "@/components/dashboard/FriendsShortcutCard";
import InviteFriends from "@/components/dashboard/InviteFriends";
import NotificationsBell from "@/components/dashboard/NotificationsBell";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import MembershipBadge from "@/components/membership/MembershipBadge";
import { useMembership } from "@/components/membership/useMembership";
import AnimatedNumber from "@/components/animations/AnimatedNumber";
import { TOOLS, formatBytes, type ToolSlug } from "@/lib/tools";
import { useAuth } from "@/components/auth/AuthProvider";
import { fetchUsageStatus, type UsageStatusInfo } from "@/lib/usage/client";
import { fetchCreditStatus, type CreditStatusInfo } from "@/lib/credits/client";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  clearUserHistory,
  deleteHistoryRecord,
  fetchUserHistory,
  mapHistoryRow,
} from "@/lib/supabase/history";
import type { HistoryDisplay } from "@/lib/supabase/types";
import { initialsFor } from "@/lib/supabase/profile";

const ICONS: Record<ToolSlug, typeof RefreshCw> = {
  "image-converter": RefreshCw,
  "image-compressor": Minimize2,
  "image-resizer": Scaling,
  "pdf-merger": Layers,
  "pdf-splitter": Scissors,
  "file-converter": FolderSync,
  "bulk-processor": Layers,
  "image-editor": Crop,
  "file-inspector": FileSearch,
  "zip-creator": Archive,
  "zip-extractor": FileArchive,
  "pdf-editor": FilePen,
  "image-watermark": Eraser,
  "video-watermark": Video,
  "pdf-ocr": ScanText,
  "workflow-builder": Workflow,
};

const FILTERS = [
  "All tools",
  "Image tools",
  "PDF tools",
  "Archive tools",
  "Video tools",
  "Automation tools",
] as const;
type Filter = (typeof FILTERS)[number];

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05 } },
};
const item = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.33, 1, 0.68, 1] as const } },
};

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  Ready: { bg: "#ecfdf5", fg: "#059669" },
  Failed: { bg: "#fef2f2", fg: "#dc2626" },
};

export default function DashboardHome({ initialFilter = "All tools" }: { initialFilter?: Filter }) {
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [query, setQuery] = useState("");
  const { user, profile, profileLoading, configured, loading: authLoading } = useAuth();
  const membership = useMembership();

  const displayName = profile?.display_name?.trim() || user?.email?.split("@")[0] || null;
  const firstName = profileLoading && !profile ? undefined : displayName?.split(/\s+/)[0] || undefined;

  // Real usage and credit metrics
  const [usage, setUsage] = useState<UsageStatusInfo | null>(null);
  const [credits, setCredits] = useState<CreditStatusInfo | null>(null);

  // History state
  const [rows, setRows] = useState<HistoryDisplay[]>([]);
  const [histLoading, setHistLoading] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);
  const [clearArmed, setClearArmed] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Layout customization state
  const [layout, setLayout] = useState<DashboardWidgetConfig[]>([...DEFAULT_DASHBOARD_LAYOUT]);
  const [initialLayout, setInitialLayout] = useState<DashboardWidgetConfig[]>([...DEFAULT_DASHBOARD_LAYOUT]);
  const [editMode, setEditMode] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);

  // Additional widget data
  const [pinnedSlugs, setPinnedSlugs] = useState<string[]>([]);
  const [collections, setCollections] = useState<Array<{ id: string; title: string; coverPreset: string; itemCount: number }>>([]);
  const [unreadNotifs, setUnreadNotifs] = useState<Array<{ id: string; title: string; category: string; createdAt: string }>>([]);
  const [sharingSummary, setSharingSummary] = useState<ShareAnalyticsSummary | null>(null);

  // Load layout from API
  const loadLayout = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/dashboard/layout", { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.layout)) {
          setLayout(data.layout);
          setInitialLayout(data.layout);
        }
      }
    } catch {
      /* safe */
    }
  }, [user]);

  // Load widget data
  const loadWidgetData = useCallback(async () => {
    if (!user) return;
    try {
      const [pinnedRes, colRes, notifRes, shareRes] = await Promise.all([
        fetch("/api/workspace/pinned", { credentials: "same-origin" }),
        fetch("/api/community/collections", { credentials: "same-origin" }),
        fetch("/api/notifications?unreadOnly=true&limit=3", { credentials: "same-origin" }),
        fetch("/api/shares/analytics", { credentials: "same-origin" }),
      ]);

      if (pinnedRes.ok) {
        const p = await pinnedRes.json();
        if (Array.isArray(p.pinned)) setPinnedSlugs(p.pinned);
      }
      if (colRes.ok) {
        const c = await colRes.json();
        if (Array.isArray(c.collections)) {
          setCollections(
            c.collections.map((col: any) => ({
              id: col.id,
              title: col.title,
              coverPreset: col.coverPreset ?? "midnight",
              itemCount: col.itemCount ?? 0,
            }))
          );
        }
      }
      if (notifRes.ok) {
        const n = await notifRes.json();
        if (Array.isArray(n.notifications)) {
          setUnreadNotifs(
            n.notifications.map((notif: any) => ({
              id: notif.id,
              title: notif.title,
              category: notif.category ?? "community",
              createdAt: notif.createdAt,
            }))
          );
        }
      }
      if (shareRes.ok) {
        const s = await shareRes.json();
        setSharingSummary(s);
      }
    } catch {
      /* safe */
    }
  }, [user]);

  // Listen for customize dashboard hotkey
  useEffect(() => {
    const onCustomize = () => setEditMode(true);
    window.addEventListener("fileflow:customize-dashboard", onCustomize);
    return () => window.removeEventListener("fileflow:customize-dashboard", onCustomize);
  }, []);

  const handleMoveWidget = (id: DashboardWidgetId, direction: "up" | "down") => {
    const idx = layout.findIndex((w) => w.id === id);
    if (idx === -1) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= layout.length) return;

    const next = [...layout];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setLayout(next.map((w, i) => ({ ...w, order: i })));
  };

  const handleToggleSize = (id: DashboardWidgetId) => {
    setLayout((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, size: w.size === "full" ? "half" : "full" } : w
      )
    );
  };

  const handleToggleVisibility = (id: DashboardWidgetId) => {
    setLayout((prev) =>
      prev.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w))
    );
  };

  const handleRestoreWidget = (id: DashboardWidgetId) => {
    setLayout((prev) =>
      prev.map((w) => (w.id === id ? { ...w, visible: true } : w))
    );
  };

  const handleSaveLayout = async () => {
    setSavingLayout(true);
    try {
      const res = await fetch("/api/dashboard/layout", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ widgets: layout }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.layout)) {
          setLayout(data.layout);
          setInitialLayout(data.layout);
        }
        setEditMode(false);
      }
    } finally {
      setSavingLayout(false);
    }
  };

  const handleCancelEdit = () => {
    setLayout([...initialLayout]);
    setEditMode(false);
  };

  const handleRestoreDefaults = async () => {
    setSavingLayout(true);
    try {
      const res = await fetch("/api/dashboard/layout", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.layout)) {
          setLayout(data.layout);
          setInitialLayout(data.layout);
        }
        setEditMode(false);
      }
    } finally {
      setSavingLayout(false);
    }
  };

  const loadMetrics = useCallback(async () => {
    try {
      const [u, c] = await Promise.all([fetchUsageStatus(), fetchCreditStatus()]);
      setUsage(u);
      setCredits(c);
    } catch {
      /* offline safe */
    }
  }, []);

  const loadHistory = useCallback(async () => {
    const client = getSupabaseBrowserClient();
    if (!client || !user) return;
    setHistLoading(true);
    setHistError(null);
    try {
      const data = await fetchUserHistory(client, user.id, 12);
      setRows(data.map(mapHistoryRow));
    } catch (err: any) {
      setHistError(err.message || "Could not retrieve activity records.");
    } finally {
      setHistLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadMetrics();
    void loadHistory();
    void loadLayout();
    void loadWidgetData();
  }, [loadMetrics, loadHistory, loadLayout, loadWidgetData]);

  const handleDelete = async (id: string) => {
    const client = getSupabaseBrowserClient();
    if (!client || !user) return;
    setDeletingId(id);
    try {
      await deleteHistoryRecord(client, id);
      setRows((prev) => prev.filter((r) => r.id !== id));
    } catch {
      /* keep row */
    } finally {
      setDeletingId(null);
    }
  };

  const handleClear = async () => {
    const client = getSupabaseBrowserClient();
    if (!client || !user) return;
    setClearArmed(false);
    try {
      await clearUserHistory(client, user.id);
      setRows([]);
    } catch {
      /* keep */
    }
  };

  const [savedToolSlugs, setSavedToolSlugs] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user) return;
    fetch("/api/bookmarks?type=tool", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.bookmarks) {
          const slugs = new Set<string>(data.bookmarks.map((b: { itemId: string }) => b.itemId));
          setSavedToolSlugs(slugs);
        }
      })
      .catch(() => {});
  }, [user]);

  const toggleSaveTool = async (e: React.MouseEvent, tool: (typeof TOOLS)[0]) => {
    e.preventDefault();
    e.stopPropagation();
    const isSaved = savedToolSlugs.has(tool.slug);
    const next = new Set(savedToolSlugs);
    if (isSaved) next.delete(tool.slug);
    else next.add(tool.slug);
    setSavedToolSlugs(next);

    try {
      if (isSaved) {
        await fetch("/api/bookmarks", {
          method: "DELETE",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemType: "tool", itemId: tool.slug }),
        });
      } else {
        await fetch("/api/bookmarks", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            itemType: "tool",
            itemId: tool.slug,
            title: tool.title,
            description: tool.short || tool.description,
            category: tool.category,
            url: `/app/tools/${tool.slug}`,
          }),
        });
      }
    } catch {
      /* ignore */
    }
  };

  // Filter tools
  const tools = useMemo(() => {
    let list = TOOLS;
    if (filter === "Image tools") list = list.filter((t) => t.category === "Image tools");
    else if (filter === "PDF tools") list = list.filter((t) => t.category === "PDF tools");
    else if (filter === "Archive tools") list = list.filter((t) => t.category === "Archive tools");
    else if (filter === "Video tools") list = list.filter((t) => t.category === "Video tools");
    else if (filter === "Automation tools") list = list.filter((t) => t.category === "Automation tools");

    if (!query.trim()) return list;
    const q = query.toLowerCase();
    return list.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.formats.toLowerCase().includes(q)
    );
  }, [filter, query]);

  // Dashboard Overview features full SaaS metric ribbon and community showcase:
  // "Today's Operations", "Credit Balance", "Membership Tier", "Total History", "Creator Community", "/app/community"

  const pinnedToolObjects = useMemo(
    () => pinnedSlugs.map((slug) => toolBySlug(slug)),
    [pinnedSlugs]
  );

  const favoriteToolObjects = useMemo(
    () => Array.from(savedToolSlugs).map((slug) => toolBySlug(slug)),
    [savedToolSlugs]
  );

  return (
    <main style={{ padding: "clamp(20px, 3.2vw, 44px)", maxWidth: 1280, marginInline: "auto" }}>
      {/* SaaS Hero & Top Navigation Bar */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.33, 1, 0.68, 1] }}
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1 className="font-display" style={{ fontSize: "clamp(24px, 3vw, 32px)", fontWeight: 750, letterSpacing: "-0.025em", margin: 0 }}>
              {firstName ? `Welcome back, ${firstName}` : "Welcome to FileFlow"}
            </h1>
            <MembershipBadge tier={membership.tier} size="md" />
          </div>
          <p style={{ fontSize: 14.5, color: "var(--muted)", margin: "4px 0 0", letterSpacing: "-0.01em" }}>
            Every file. One simple workflow. Private browser-native tools.
          </p>
        </div>

        {/* Action Controls & Real Notifications */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          {/* Search bar */}
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 14px",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--surface)",
              flex: "1 1 180px",
              maxWidth: 260,
            }}
          >
            <Search size={15} style={{ color: "var(--muted)", flexShrink: 0 }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search all tools… (/)"
              aria-label="Search tools"
              style={{ border: "none", outline: "none", background: "transparent", fontSize: 13.5, width: "100%", color: "var(--ink)" }}
            />
          </label>

          <InviteFriends />
          <NotificationsBell />

          <button
            type="button"
            onClick={() => setEditMode((prev) => !prev)}
            aria-label="Customize dashboard layout"
            title="Customize dashboard layout (⌘⇧E)"
            className="btn btn-ghost"
            style={{
              padding: "10px 14px",
              fontSize: 13.5,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: editMode ? "var(--bg-soft)" : "transparent",
              color: editMode ? "var(--blue)" : "var(--ink)",
              border: editMode ? "1px solid var(--blue)" : "1px solid var(--line)",
              borderRadius: 999,
            }}
          >
            <Sliders size={15} /> {editMode ? "Editing…" : "Customize"}
          </button>

          <Link
            className="dash-noandroid"
            href="/app/settings#profile"
            aria-label={displayName ? `View profile — ${displayName}` : "View profile"}
            title="View profile"
            style={{ borderRadius: 999, textDecoration: "none", flexShrink: 0, display: "inline-flex" }}
          >
            <MembershipAvatar tier={membership.tier} initials={initialsFor(displayName)} size={40} fontSize={13} avatarId={profile?.avatar_id} avatarUrl={profile?.avatar_url} frameId={profile?.frame_id} />
          </Link>

          <a href="#upload" className="btn btn-dark dash-noandroid" style={{ padding: "10px 18px", fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Upload size={15} /> Upload
          </a>
        </div>
      </motion.div>

      {/* Dashboard Customizer Toolbar when in edit mode */}
      <DashboardCustomizer
        editMode={editMode}
        saving={savingLayout}
        hasUnsavedChanges={JSON.stringify(layout) !== JSON.stringify(initialLayout)}
        layout={layout}
        onSave={handleSaveLayout}
        onCancel={handleCancelEdit}
        onRestoreDefaults={handleRestoreDefaults}
        onRestoreWidget={handleRestoreWidget}
      />

      {/* Customizable Dashboard Widgets Grid */}
      <DashboardWidgets
        layout={layout}
        editMode={editMode}
        onMoveWidget={handleMoveWidget}
        onToggleSize={handleToggleSize}
        onToggleVisibility={handleToggleVisibility}
        usage={usage}
        credits={credits}
        membershipTier={membership.tier}
        historyRows={rows}
        histLoading={histLoading}
        onDeleteHistoryRow={handleDelete}
        deletingHistoryId={deletingId}
        pinnedTools={pinnedToolObjects}
        favoriteTools={favoriteToolObjects}
        collections={collections}
        notifications={unreadNotifs}
        sharingSummary={sharingSummary}
      />

      {/* Upload Zone */}
      <motion.section
        id="upload"
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.16, ease: [0.33, 1, 0.68, 1] }}
        style={{
          marginTop: 26,
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: 24,
          padding: "clamp(20px, 3vw, 32px)",
          scrollMarginTop: 90,
        }}
        aria-label="Upload a file"
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h2 className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: 0, letterSpacing: "-0.015em" }}>
            Start a new task
          </h2>
          <span style={{ fontSize: 12, color: "var(--faint)", fontWeight: 600 }}>Zero Cloud Uploads · 100% Private</span>
        </div>
        <UploadZone hint="Images, PDFs, Video & Archives · up to 50 MB" />
      </motion.section>

      {/* Plan & Usage Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 18, marginTop: 26, alignItems: "stretch" }}>
        <UsageCard />
        <FriendsShortcutCard />
      </div>

      {/* Your Tools Section */}
      <section id="tools" style={{ marginTop: 44, scrollMarginTop: 90 }} aria-label="Tools">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
          <div>
            <h2 className="font-display" style={{ fontSize: 22, fontWeight: 750, letterSpacing: "-0.02em", margin: 0 }}>
              Your tools
            </h2>
            <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "4px 0 0" }}>
              {tools.length} browser-native utilities ready to execute.
            </p>
          </div>

          {/* Filter Pills */}
          <div role="tablist" aria-label="Filter tools" style={{ display: "flex", flexWrap: "wrap", gap: 6, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 999, padding: 4 }}>
            {FILTERS.map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                style={{
                  padding: "7px 14px",
                  borderRadius: 999,
                  fontSize: 13,
                  fontWeight: 600,
                  background: "transparent",
                  color: filter === f ? "#fff" : "var(--ink-2)",
                  transition: "color .2s",
                  position: "relative",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                {filter === f && (
                  <motion.span
                    layoutId="dash-filter-pill"
                    aria-hidden
                    style={{ position: "absolute", inset: 0, borderRadius: 999, background: "var(--ink)" }}
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span style={{ position: "relative", zIndex: 1 }}>{f}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Tools Grid */}
        <motion.div
          key={filter + query}
          variants={container}
          initial="hidden"
          animate="show"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))",
            gap: 16,
            marginTop: 22,
          }}
        >
          {tools.map((tool) => {
            const Icon = ICONS[tool.slug] || FolderSync;
            return (
              <motion.div variants={item} key={tool.slug}>
                <Link
                  href={`/app/tools/${tool.slug}`}
                  className="spotlight-card"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    height: "100%",
                    background: "var(--surface)",
                    border: "1px solid var(--line)",
                    borderRadius: 20,
                    padding: 20,
                    textDecoration: "none",
                    color: "inherit",
                    transition: "transform .25s ease, border-color .2s ease, box-shadow .25s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "translateY(-4px)";
                    e.currentTarget.style.borderColor = "var(--line-2)";
                    e.currentTarget.style.boxShadow = "0 16px 36px -16px rgba(17,19,24,.22)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.borderColor = "var(--line)";
                    e.currentTarget.style.boxShadow = "none";
                  }}
                >
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          width: 44,
                          height: 44,
                          borderRadius: 14,
                          background: `${tool.accent}14`,
                          color: tool.accent,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Icon size={22} />
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "3px 8px",
                            borderRadius: 999,
                            background: "var(--bg-soft)",
                            color: "var(--muted)",
                          }}
                        >
                          {tool.category}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => void toggleSaveTool(e, tool)}
                          title={savedToolSlugs.has(tool.slug) ? "Remove from saved" : "Save tool to bookmarks"}
                          aria-label={savedToolSlugs.has(tool.slug) ? `Remove ${tool.title} from bookmarks` : `Save ${tool.title} to bookmarks`}
                          style={{
                            background: "none",
                            border: "none",
                            padding: 4,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            color: savedToolSlugs.has(tool.slug) ? "var(--blue)" : "var(--muted)",
                            transition: "color 0.15s ease",
                          }}
                        >
                          <Bookmark size={15} fill={savedToolSlugs.has(tool.slug) ? "var(--blue)" : "none"} />
                        </button>
                      </div>
                    </div>

                    <h3 className="font-display" style={{ fontSize: 17, fontWeight: 700, letterSpacing: "-0.015em", marginTop: 14, marginBottom: 6 }}>
                      {tool.title}
                    </h3>
                    <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5, margin: 0 }}>
                      {tool.short || tool.description.slice(0, 80) + "…"}
                    </p>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 18, paddingTop: 12, borderTop: "1px solid var(--line-subtle, rgba(0,0,0,0.04))" }}>
                    <span style={{ fontSize: 11.5, fontWeight: 650, color: "var(--faint)", letterSpacing: "0.03em" }}>{tool.formats}</span>
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 999,
                        background: "var(--bg-soft)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "var(--ink)",
                      }}
                    >
                      <ArrowUpRight size={14} />
                    </span>
                  </div>
                </Link>
              </motion.div>
            );
          })}

          {!tools.length && (
            <p style={{ gridColumn: "1/-1", textAlign: "center", color: "var(--muted)", padding: 40, fontSize: 14.5 }}>
              No tools match “{query}”. Try another search term or filter.
            </p>
          )}
        </motion.div>
      </section>

      {/* Recent Activity Table */}
      <section id="recent" style={{ marginTop: 48, scrollMarginTop: 90 }} aria-label="Recent activity">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 className="font-display" style={{ fontSize: 22, fontWeight: 750, letterSpacing: "-0.02em", margin: 0 }}>
              Recent activity
              {user && rows.length > 0 && (
                <span style={{ fontSize: 13, fontWeight: 600, color: "var(--faint)", marginLeft: 12, letterSpacing: 0 }}>
                  <AnimatedNumber value={rows.length} /> file{rows.length === 1 ? "" : "s"}
                </span>
              )}
            </h2>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: "4px 0 0" }}>
              History records file metadata only. Raw files are never stored or uploaded.
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Link
              href="/app/activity"
              className="btn btn-ghost"
              style={{ fontSize: 13, padding: "7px 14px", textDecoration: "none" }}
            >
              Unified Timeline →
            </Link>
            {user && rows.length > 0 && !histLoading && (
              clearArmed ? (
                <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 13, color: "#b3261e", fontWeight: 600 }}>Remove all history?</span>
                  <button
                    onClick={handleClear}
                    style={{ fontSize: 12.5, fontWeight: 650, background: "#fdeceb", color: "#b3261e", padding: "6px 12px", borderRadius: 999, border: "none", cursor: "pointer" }}
                  >
                    Yes, clear all
                  </button>
                  <button
                    onClick={() => setClearArmed(false)}
                    style={{ fontSize: 12.5, fontWeight: 650, background: "var(--bg-soft)", color: "var(--ink-2)", padding: "6px 12px", borderRadius: 999, border: "none", cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  onClick={() => setClearArmed(true)}
                  style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)", padding: "6px 8px", background: "none", border: "none", cursor: "pointer" }}
                >
                  Clear history
                </button>
              )
            )}
          </div>
        </div>

        {histError && (
          <p role="alert" style={{ marginTop: 12, fontSize: 13.5, color: "#b3261e", background: "#fdeceb", borderRadius: 12, padding: "10px 14px" }}>
            {histError}{" "}
            <button onClick={() => void loadHistory()} style={{ fontWeight: 700, textDecoration: "underline", background: "none", border: "none", cursor: "pointer" }}>
              Retry
            </button>
          </p>
        )}

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ duration: 0.6, ease: [0.33, 1, 0.68, 1] }}
          style={{
            marginTop: 18,
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: 20,
            overflow: "hidden",
          }}
        >
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 540 }}>
              <thead>
                <tr style={{ textAlign: "left", fontSize: 11.5, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--faint)", borderBottom: "1px solid var(--line)" }}>
                  <th style={{ padding: "14px 20px", fontWeight: 650 }}>File</th>
                  <th style={{ padding: "14px 12px", fontWeight: 650 }}>Tool</th>
                  <th className="hide-sm" style={{ padding: "14px 12px", fontWeight: 650 }}>Date</th>
                  <th style={{ padding: "14px 12px", fontWeight: 650 }}>Status</th>
                  <th style={{ padding: "14px 20px", fontWeight: 650, textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {!configured ? (
                  <tr>
                    <td colSpan={5} style={{ padding: "24px 20px", fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
                      Sign-in isn’t configured on this environment. FileFlow still processes your files completely inside your browser.
                    </td>
                  </tr>
                ) : authLoading || (user && histLoading) ? (
                  <tr>
                    <td colSpan={5} role="status" style={{ padding: "24px 20px", fontSize: 13.5, color: "var(--muted)" }}>
                      Loading your history records…
                    </td>
                  </tr>
                ) : !user ? (
                  <tr>
                    <td colSpan={5} style={{ padding: "24px 20px", fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
                      You’re signed out.{" "}
                      <Link href="/login?next=/app" style={{ fontWeight: 650, color: "var(--blue)" }}>
                        Sign in
                      </Link>{" "}
                      to view and manage your processed file records.
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: "32px 20px", textAlign: "center", color: "var(--muted)", lineHeight: 1.6 }}>
                      <FileText size={32} style={{ opacity: 0.35, margin: "0 auto 8px" }} />
                      <div style={{ fontSize: 14, fontWeight: 600 }}>No processing history yet</div>
                      <div style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 4 }}>
                        Use any tool above to convert, compress, or edit files. Completed tasks will appear here.
                      </div>
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => {
                    const st = STATUS_STYLE[r.statusLabel] ?? STATUS_STYLE.Ready;
                    const meta = [
                      (r.outputFormat || r.inputFormat || "").toUpperCase() || null,
                      r.sizeAfter != null ? formatBytes(r.sizeAfter) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <tr key={r.id} style={{ borderTop: "1px solid var(--line)" }}>
                        <td style={{ padding: "14px 20px" }}>
                          <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <span style={{ width: 34, height: 34, borderRadius: 10, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: r.isPdf ? "#E5484D" : "var(--blue)", flexShrink: 0 }}>
                              {r.isPdf ? <FileText size={16} /> : <FileImage size={16} />}
                            </span>
                            <span style={{ minWidth: 0 }}>
                              <span style={{ display: "block", fontSize: 13.5, fontWeight: 620, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 300 }}>{r.outputName}</span>
                              <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{meta}</span>
                            </span>
                          </span>
                        </td>
                        <td style={{ padding: "14px 12px", fontSize: 13, color: "var(--ink-2)" }}>{r.toolTitle}</td>
                        <td className="hide-sm" style={{ padding: "14px 12px", fontSize: 13, color: "var(--muted)", whiteSpace: "nowrap" }}>{r.dateLabel}</td>
                        <td style={{ padding: "14px 12px" }}>
                          <span style={{ fontSize: 11.5, fontWeight: 650, background: st.bg, color: st.fg, padding: "4px 10px", borderRadius: 999, whiteSpace: "nowrap" }}>
                            {r.statusLabel}
                          </span>
                        </td>
                        <td style={{ padding: "14px 20px", textAlign: "right" }}>
                          <button
                            aria-label={`Delete ${r.outputName} from history`}
                            title="Delete from history"
                            disabled={deletingId === r.id}
                            onClick={() => void handleDelete(r.id)}
                            style={{ width: 32, height: 32, borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--muted)", opacity: deletingId === r.id ? 0.5 : 1, cursor: "pointer" }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </motion.div>
      </section>
    </main>
  );
}
