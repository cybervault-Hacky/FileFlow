"use client";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowUpRight,
  Bell,
  Crop,
  Eraser,
  FileArchive,
  FileImage,
  FilePen,
  FileSearch,
  FileText,
  FolderSync,
  Layers,
  Minimize2,
  RefreshCw,
  Scaling,
  Scissors,
  ScanText,
  Search,
  Trash2,
  Upload,
  Video,
  Workflow,
} from "lucide-react";
import UploadZone from "../landing/UploadZone";
import UsageCard from "@/components/dashboard/UsageCard";
import FriendsShortcutCard from "@/components/dashboard/FriendsShortcutCard";
import InviteFriends from "@/components/dashboard/InviteFriends";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import { useMembership } from "@/components/membership/useMembership";
import AnimatedNumber from "@/components/animations/AnimatedNumber";
import { TOOLS, formatBytes, type ToolSlug } from "@/lib/tools";
import { useAuth } from "@/components/auth/AuthProvider";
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

const FILTERS = ["All tools", "Image tools", "PDF tools", "Archive tools", "Video tools", "Automation tools"] as const;
type Filter = (typeof FILTERS)[number];

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07 } },
};
const item = {
  hidden: { opacity: 0, y: 26 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: [0.33, 1, 0.68, 1] as const } },
};

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  Ready: { bg: "#e6f6ef", fg: "#0b7a52" },
  Failed: { bg: "#fdeceb", fg: "#b3261e" },
};

export default function DashboardHome({ initialFilter = "All tools" }: { initialFilter?: Filter }) {
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [query, setQuery] = useState("");
  const { user, profile, profileLoading, configured, loading: authLoading } = useAuth();
  const displayName =
    profile?.display_name?.trim() || user?.email?.split("@")[0] || null;
  /* Personalized greeting — held back while the profile loads so the
     email-prefix fallback doesn't flash as the saved first name. */
  const membership = useMembership();
  const firstName =
    profileLoading && !profile ? undefined : displayName?.split(/\s+/)[0] || undefined;

  /* ---- notifications popover ----
     FileFlow has no notification backend (no alerts/emails are sent), so
     the bell opens an honest panel instead of pretending to list
     notifications. It reflects the device-local preference stored by
     Settings ("fileflow:prefs") and links to where that preference lives. */
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifPref, setNotifPref] = useState<boolean | null>(null);
  const bellRef = useRef<HTMLButtonElement | null>(null);
  const notifPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!notifOpen) return;
    try {
      const raw = window.localStorage.getItem("fileflow:prefs");
      const saved = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
      setNotifPref(typeof saved?.notif === "boolean" ? saved.notif : null);
    } catch {
      setNotifPref(null);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNotifOpen(false);
        bellRef.current?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (bellRef.current?.contains(t) || notifPanelRef.current?.contains(t)) return;
      setNotifOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [notifOpen]);

  /* ---- real processing history (signed-in users only) ---- */
  const [rows, setRows] = useState<HistoryDisplay[]>([]);
  const [histLoading, setHistLoading] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);
  const [clearArmed, setClearArmed] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    const client = getSupabaseBrowserClient();
    if (!client || !user) return;
    setHistLoading(true);
    setHistError(null);
    try {
      const data = await fetchUserHistory(client, user.id, 8);
      setRows(data.map(mapHistoryRow));
    } catch {
      setHistError("We couldn’t load your history. Check your connection and try again.");
    } finally {
      setHistLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (configured && user) void loadHistory();
    else setRows([]);
  }, [configured, user, loadHistory]);

  const handleDelete = async (id: string) => {
    const client = getSupabaseBrowserClient();
    if (!client || deletingId) return;
    const snapshot = rows;
    setRows((rs) => rs.filter((r) => r.id !== id));
    setDeletingId(id);
    setHistError(null);
    try {
      await deleteHistoryRecord(client, id);
    } catch {
      setRows(snapshot);
      setHistError("Couldn’t delete that entry — please try again.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleClear = async () => {
    const client = getSupabaseBrowserClient();
    if (!client || !user) return;
    const snapshot = rows;
    setRows([]);
    setClearArmed(false);
    setHistError(null);
    try {
      await clearUserHistory(client, user.id);
    } catch {
      setRows(snapshot);
      setHistError("Couldn’t clear your history — please try again.");
    }
  };

  const tools = useMemo(
    () =>
      TOOLS.filter(
        (t) =>
          (filter === "All tools" || t.category === filter || t.category === "All tools") &&
          (t.title + t.short).toLowerCase().includes(query.toLowerCase())
      ),
    [filter, query]
  );

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {/* header */}
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 20, flexWrap: "wrap" }}
      >
        <motion.div variants={item}>
          <h1 className="font-display" style={{ fontSize: "clamp(30px,4vw,42px)", fontWeight: 730, letterSpacing: "-0.035em", lineHeight: 1.08 }}>
            Good morning{firstName ? `, ${firstName}` : ""}. <span className="font-serif-i" style={{ color: "var(--blue)", fontWeight: 400 }}>Ready to work?</span>
          </h1>
        </motion.div>

        <motion.div variants={item} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", position: "relative" }}>
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 9,
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 999,
              padding: "11px 17px",
              flex: "1 1 180px",
            }}
          >
            <Search size={16} style={{ color: "var(--muted)", flexShrink: 0 }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools…"
              aria-label="Search tools"
              style={{ border: "none", outline: "none", background: "transparent", fontSize: 14, width: "100%" }}
            />
          </label>
          <InviteFriends />
          <button
            ref={bellRef}
            aria-label="Notifications"
            aria-haspopup="dialog"
            aria-expanded={notifOpen}
            aria-controls="notifications-panel"
            onClick={() => setNotifOpen((v) => !v)}
            style={{ width: 44, height: 44, borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            <Bell size={18} />
          </button>
          <AnimatePresence>
            {notifOpen && (
              <motion.div
                ref={notifPanelRef}
                id="notifications-panel"
                role="dialog"
                aria-label="Notifications"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.33, 1, 0.68, 1] }}
                style={{
                  position: "absolute",
                  top: "calc(100% + 12px)",
                  right: 0,
                  width: "min(320px, calc(100vw - 44px))",
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  borderRadius: 18,
                  boxShadow: "0 28px 56px -20px rgba(17,19,24,.28)",
                  padding: 18,
                  zIndex: 60,
                  textAlign: "left",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 36, height: 36, borderRadius: 12, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--blue)", flexShrink: 0 }}>
                    <Bell size={17} />
                  </span>
                  <p className="font-display" style={{ fontSize: 15.5, fontWeight: 700, letterSpacing: "-0.015em" }}>
                    Notifications
                  </p>
                </div>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "var(--muted)", marginTop: 10 }}>
                  FileFlow doesn’t send in-app notifications or notification emails yet, so there’s nothing to
                  show here. Work you finish while signed in appears in Recent activity below.
                </p>
                {notifPref !== null && (
                  <p style={{ fontSize: 12.5, lineHeight: 1.6, color: "var(--faint)", marginTop: 10 }}>
                    Saved on this device: task notifications {notifPref ? "on" : "off"}.
                  </p>
                )}
                <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 14 }}>
                  <Link
                    href="/app/settings#notifications"
                    onClick={() => setNotifOpen(false)}
                    style={{ fontSize: 13.5, fontWeight: 650, color: "var(--blue)" }}
                  >
                    Notification settings
                  </Link>
                  <a
                    href="#recent"
                    onClick={() => setNotifOpen(false)}
                    style={{ fontSize: 13.5, fontWeight: 650, color: "var(--blue)" }}
                  >
                    Recent activity
                  </a>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <Link
            className="dash-noandroid"
            href="/app/settings#profile"
            aria-label={displayName ? `View profile — ${displayName}` : "View profile"}
            title="View profile"
            style={{ borderRadius: 999, textDecoration: "none", flexShrink: 0, display: "inline-flex" }}
          >
            <MembershipAvatar tier={membership.tier} initials={initialsFor(displayName)} size={44} fontSize={13} avatarId={profile?.avatar_id} />
          </Link>
          <a href="#upload" className="btn btn-dark dash-noandroid" style={{ padding: "13px 20px", fontSize: 14 }}>
            <Upload size={16} /> Upload
          </a>
        </motion.div>
      </motion.div>

      {/* upload */}
      <motion.section
        id="upload"
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.15, ease: [0.33, 1, 0.68, 1] }}
        style={{
          marginTop: 34,
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: 26,
          padding: "clamp(20px,3vw,32px)",
          scrollMarginTop: 90,
        }}
        aria-label="Upload a file"
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18, flexWrap: "wrap", gap: 8 }}>
          <h2 className="font-display" style={{ fontSize: 19, fontWeight: 700, letterSpacing: "-0.02em" }}>
            Start a new task
          </h2>
        </div>
        <UploadZone hint="Images & PDFs · up to 50 MB" />
      </motion.section>

      {/* plan & usage (server-authoritative counts) */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))", gap: 20, marginTop: 34, alignItems: "stretch" }}>
        <UsageCard />
        <FriendsShortcutCard />
      </div>

      {/* tools */}
      <section id="tools" style={{ marginTop: 48, scrollMarginTop: 90 }} aria-label="Tools">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
          <h2 className="font-display" style={{ fontSize: 24, fontWeight: 720, letterSpacing: "-0.025em" }}>
            Your tools
          </h2>
          <div role="tablist" aria-label="Filter tools" style={{ display: "flex", flexWrap: "wrap", gap: 6, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 999, padding: 5 }}>
            {FILTERS.map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                style={{
                  padding: "8px 16px",
                  borderRadius: 999,
                  fontSize: 13.5,
                  fontWeight: 600,
                  background: "transparent",
                  color: filter === f ? "#fff" : "var(--ink-2)",
                  transition: "color .25s",
                  position: "relative",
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

        <motion.div
          key={filter + query}
          variants={container}
          initial="hidden"
          animate="show"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,300px),1fr))",
            gap: 18,
            marginTop: 24,
          }}
        >
          {tools.map((tool) => {
            const Icon = ICONS[tool.slug];
            return (
              <motion.div variants={item} key={tool.slug}>
                <Link
                  href={`/app/tools/${tool.slug}`}
                  className="spotlight-card"
                  onMouseMove={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
                    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
                  }}
                  style={{
                    display: "block",
                    height: "100%",
                    background: "var(--surface)",
                    border: "1px solid var(--line)",
                    borderRadius: 22,
                    padding: 24,
                    transition: "transform .4s var(--ease-out), border-color .3s, box-shadow .4s",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "translateY(-5px)";
                    e.currentTarget.style.borderColor = "var(--line-2)";
                    e.currentTarget.style.boxShadow = "0 24px 44px -22px rgba(17,19,24,.28)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.boxShadow = "none";
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      width: 50,
                      height: 50,
                      borderRadius: 16,
                      background: `${tool.accent}14`,
                      color: tool.accent,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon size={24} />
                  </span>
                  <h3 className="font-display" style={{ fontSize: 18.5, fontWeight: 700, letterSpacing: "-0.02em", marginTop: 16 }}>
                    {tool.title}
                  </h3>
                  <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 20 }}>
                    <span style={{ fontSize: 12, fontWeight: 650, color: "var(--faint)", letterSpacing: "0.04em" }}>{tool.formats}</span>
                    <span
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 999,
                        background: "var(--bg-soft)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <ArrowUpRight size={16} />
                    </span>
                  </span>
                </Link>
              </motion.div>
            );
          })}
          {!tools.length && (
            <p style={{ gridColumn: "1/-1", textAlign: "center", color: "var(--muted)", padding: 30, fontSize: 15 }}>
              No tools match “{query}”. Try another search.
            </p>
          )}
        </motion.div>
      </section>

      {/* recent activity */}
      <section id="recent" style={{ marginTop: 52, scrollMarginTop: 90 }} aria-label="Recent activity">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <h2 className="font-display" style={{ fontSize: 24, fontWeight: 720, letterSpacing: "-0.025em" }}>
            Recent activity
            {user && rows.length > 0 && (
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--faint)", marginLeft: 12, letterSpacing: 0 }}>
                <AnimatedNumber value={rows.length} /> file{rows.length === 1 ? "" : "s"}
              </span>
            )}
          </h2>
          {user && rows.length > 0 && !histLoading && (
            clearArmed ? (
              <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                <span style={{ fontSize: 13.5, color: "#b3261e", fontWeight: 600 }}>Remove all history?</span>
                <button
                  onClick={handleClear}
                  style={{ fontSize: 13, fontWeight: 650, background: "#fdeceb", color: "#b3261e", padding: "7px 13px", borderRadius: 999 }}
                >
                  Yes, clear all
                </button>
                <button
                  onClick={() => setClearArmed(false)}
                  style={{ fontSize: 13, fontWeight: 650, background: "var(--bg-soft)", color: "var(--ink-2)", padding: "7px 13px", borderRadius: 999 }}
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button
                onClick={() => setClearArmed(true)}
                style={{ fontSize: 13, fontWeight: 650, color: "var(--muted)", padding: "7px 4px" }}
              >
                Clear history
              </button>
            )
          )}
        </div>
        {histError && (
          <p role="alert" style={{ marginTop: 12, fontSize: 13.5, color: "#b3261e", background: "#fdeceb", borderRadius: 12, padding: "11px 15px" }}>
            {histError}{" "}
            <button onClick={() => void loadHistory()} style={{ fontWeight: 700, textDecoration: "underline" }}>
              Retry
            </button>
          </p>
        )}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.8, ease: [0.33, 1, 0.68, 1] }}
          style={{
            marginTop: 20,
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: 22,
            overflow: "hidden",
          }}
        >
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 540 }}>
              <thead>
                <tr style={{ textAlign: "left", fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--faint)" }}>
                  <th style={{ padding: "16px 22px", fontWeight: 650 }}>File</th>
                  <th style={{ padding: "16px 12px", fontWeight: 650 }}>Tool</th>
                  <th className="hide-sm" style={{ padding: "16px 12px", fontWeight: 650 }}>Date</th>
                  <th style={{ padding: "16px 12px", fontWeight: 650 }}>Status</th>
                  <th style={{ padding: "16px 22px", fontWeight: 650, textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {!configured ? (
                  <tr style={{ borderTop: "1px solid var(--line)" }}>
                    <td colSpan={5} style={{ padding: "26px 22px", fontSize: 14, color: "var(--muted)", lineHeight: 1.65 }}>
                      Sign-in isn’t configured yet, so there’s no synced history to show. The tools above still
                      process files entirely in your browser — nothing is uploaded.
                    </td>
                  </tr>
                ) : authLoading || (user && histLoading) ? (
                  <tr style={{ borderTop: "1px solid var(--line)" }}>
                    <td colSpan={5} role="status" style={{ padding: "26px 22px", fontSize: 14, color: "var(--muted)" }}>
                      Loading your history…
                    </td>
                  </tr>
                ) : !user ? (
                  <tr style={{ borderTop: "1px solid var(--line)" }}>
                    <td colSpan={5} style={{ padding: "26px 22px", fontSize: 14, color: "var(--muted)", lineHeight: 1.65 }}>
                      You’re signed out.{" "}
                      <Link href="/login?next=/app" style={{ fontWeight: 650, color: "var(--blue)" }}>
                        Sign in
                      </Link>{" "}
                      to see the files you’ve processed here.
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr style={{ borderTop: "1px solid var(--line)" }}>
                    <td colSpan={5} style={{ padding: "26px 22px", fontSize: 14, color: "var(--muted)", lineHeight: 1.65 }}>
                      No files yet. Convert, compress, resize, merge or split something while signed in and
                      it will appear here.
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
                        <td style={{ padding: "15px 22px" }}>
                          <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <span style={{ width: 36, height: 36, borderRadius: 11, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: r.isPdf ? "#E5484D" : "var(--blue)", flexShrink: 0 }}>
                              {r.isPdf ? <FileText size={17} /> : <FileImage size={17} />}
                            </span>
                            <span style={{ minWidth: 0 }}>
                              <span style={{ display: "block", fontSize: 14, fontWeight: 620, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 320 }}>{r.outputName}</span>
                              <span style={{ fontSize: 12, color: "var(--muted)" }}>{meta}</span>
                            </span>
                          </span>
                        </td>
                        <td style={{ padding: "15px 12px", fontSize: 13.5, color: "var(--ink-2)" }}>{r.toolTitle}</td>
                        <td className="hide-sm" style={{ padding: "15px 12px", fontSize: 13.5, color: "var(--muted)", whiteSpace: "nowrap" }}>{r.dateLabel}</td>
                        <td style={{ padding: "15px 12px" }}>
                          <span style={{ fontSize: 12, fontWeight: 650, background: st.bg, color: st.fg, padding: "5px 11px", borderRadius: 999, whiteSpace: "nowrap" }}>
                            {r.statusLabel}
                          </span>
                        </td>
                        <td style={{ padding: "15px 22px", textAlign: "right" }}>
                          <button
                            aria-label={`Delete ${r.outputName} from history`}
                            title="Delete from history"
                            disabled={deletingId === r.id}
                            onClick={() => void handleDelete(r.id)}
                            style={{ width: 36, height: 36, borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--muted)", opacity: deletingId === r.id ? 0.5 : 1 }}
                          >
                            <Trash2 size={16} />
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
        {user && rows.length > 0 && (
          <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 12, lineHeight: 1.6 }}>
            History stores filenames and sizes only — original files aren’t uploaded or kept, so they can’t be
            re-downloaded from here.
          </p>
        )}
      </section>
    </main>
  );
}
