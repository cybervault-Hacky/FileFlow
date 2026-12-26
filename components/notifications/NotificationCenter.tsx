"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  CheckCheck,
  Trash2,
  Sliders,
  Shield,
  Users,
  MessageCircle,
  Share2,
  CreditCard,
  User,
  Globe,
  Check,
  X,
  Lock,
} from "lucide-react";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import { initialsFor } from "@/lib/supabase/profile";
import type { IdentityTier } from "@/lib/membership/tiers";
import type { NotificationCategory, NotificationPreferences } from "@/lib/notifications";

export interface NotificationItem {
  id: string;
  type: string;
  category: NotificationCategory;
  title: string;
  body: string | null;
  link: string | null;
  is_read: boolean;
  created_at: string;
  actor?: {
    id: string;
    displayName: string | null;
    avatarId: string | null;
    avatarUrl: string | null;
    frameId?: string | null;
    identityTier: IdentityTier;
  } | null;
}

const CATEGORIES: Array<{ key: "all" | NotificationCategory; label: string; icon: React.ElementType }> = [
  { key: "all", label: "All", icon: Bell },
  { key: "community", label: "Community", icon: Globe },
  { key: "friends", label: "Friends", icon: Users },
  { key: "chat", label: "Chat", icon: MessageCircle },
  { key: "sharing", label: "Sharing", icon: Share2 },
  { key: "membership", label: "Membership", icon: CreditCard },
  { key: "account", label: "Account", icon: User },
  { key: "security", label: "Security", icon: Shield },
];

export default function NotificationCenter() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<"all" | NotificationCategory>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefNotice, setPrefNotice] = useState<string | null>(null);

  const PAGE_SIZE = 25;

  const loadNotifications = useCallback(
    async (resetOffset = false) => {
      setLoading(true);
      setError(null);
      const currentOffset = resetOffset ? 0 : offset;

      try {
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(currentOffset),
        });
        if (activeCategory !== "all") params.set("category", activeCategory);
        if (unreadOnly) params.set("unreadOnly", "true");

        const res = await fetch(`/api/notifications?${params.toString()}`, { credentials: "same-origin" });
        if (!res.ok) throw new Error("Failed to load notifications");
        const data = await res.json();

        const list = (data.notifications ?? []) as NotificationItem[];
        setItems((prev) => (resetOffset ? list : [...prev, ...list]));
        setUnreadCount(data.unreadCount ?? 0);
        setCategoryCounts(data.categoryCounts ?? {});
        setHasMore(list.length === PAGE_SIZE);
        if (resetOffset) setOffset(0);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error loading notifications");
      } finally {
        setLoading(false);
      }
    },
    [activeCategory, unreadOnly, offset]
  );

  // Reload when category or unread filter changes
  useEffect(() => {
    void loadNotifications(true);
  }, [activeCategory, unreadOnly]);

  // Load preferences
  const loadPreferences = async () => {
    try {
      const res = await fetch("/api/notifications/preferences", { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        setPrefs(data.preferences);
      }
    } catch {
      /* ignore */
    }
  };

  const markAllRead = async () => {
    try {
      await fetch("/api/notifications/read", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(activeCategory !== "all" ? { category: activeCategory } : {}),
      });

      setItems((prev) =>
        prev.map((item) =>
          activeCategory === "all" || item.category === activeCategory ? { ...item, is_read: true } : item
        )
      );

      if (activeCategory === "all") {
        setUnreadCount(0);
        setCategoryCounts({});
      } else {
        setUnreadCount((c) => Math.max(0, c - (categoryCounts[activeCategory] ?? 0)));
        setCategoryCounts((prev) => ({ ...prev, [activeCategory]: 0 }));
      }
    } catch {
      /* error */
    }
  };

  const markOneRead = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      await fetch("/api/notifications/read", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, is_read: true } : item)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      /* error */
    }
  };

  const dismissOne = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      await fetch("/api/notifications", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch {
      /* error */
    }
  };

  const savePreferences = async (updated: NotificationPreferences) => {
    setSavingPrefs(true);
    setPrefNotice(null);
    try {
      const res = await fetch("/api/notifications/preferences", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      });
      if (res.ok) {
        setPrefs(updated);
        setPrefNotice("Notification preferences updated.");
      } else {
        setPrefNotice("Failed to save preferences.");
      }
    } catch {
      setPrefNotice("Network error saving preferences.");
    } finally {
      setSavingPrefs(false);
    }
  };

  const getCategoryIcon = (category: NotificationCategory) => {
    switch (category) {
      case "friends":
        return Users;
      case "chat":
        return MessageCircle;
      case "sharing":
        return Share2;
      case "membership":
        return CreditCard;
      case "account":
        return User;
      case "security":
        return Shield;
      default:
        return Globe;
    }
  };

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: "28px 20px 80px" }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
          marginBottom: 24,
        }}
      >
        <div>
          <h1 className="font-display" style={{ fontSize: 28, fontWeight: 720, margin: 0, letterSpacing: "-0.02em" }}>
            Notification Center
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 14.5, color: "var(--muted)" }}>
            Review notifications, filter by category, and configure notification preferences.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={markAllRead}
            disabled={unreadCount === 0}
            className="btn btn-ghost"
            style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13.5, padding: "9px 15px" }}
          >
            <CheckCheck size={16} /> Mark all read
          </button>
          <button
            type="button"
            onClick={() => {
              void loadPreferences();
              setPreferencesOpen(true);
            }}
            className="btn btn-ghost"
            style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13.5, padding: "9px 15px" }}
          >
            <Sliders size={16} /> Preferences
          </button>
        </div>
      </div>

      {/* Category Tabs & Filter Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
          paddingBottom: 16,
          borderBottom: "1px solid var(--line)",
          marginBottom: 20,
        }}
      >
        {/* Categories Rail */}
        <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = activeCategory === cat.key;
            const count = cat.key === "all" ? unreadCount : categoryCounts[cat.key] ?? 0;

            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setActiveCategory(cat.key)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "7px 14px",
                  borderRadius: 999,
                  fontSize: 13.5,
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
                {count > 0 && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "1px 6px",
                      borderRadius: 999,
                      background: active ? "rgba(255,255,255,0.2)" : "var(--blue)",
                      color: "#fff",
                    }}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Read / Unread toggle */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--muted)", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
              style={{ accentColor: "var(--blue)", width: 15, height: 15 }}
            />
            Unread only
          </label>
        </div>
      </div>

      {/* Notification List */}
      {loading && items.length === 0 ? (
        <div style={{ display: "grid", gap: 12 }}>
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              style={{
                height: 72,
                borderRadius: 16,
                background: "var(--surface)",
                border: "1px solid var(--line)",
                animation: "pulse 1.5s infinite",
              }}
            />
          ))}
        </div>
      ) : error ? (
        <div style={{ padding: "32px 20px", textAlign: "center", color: "#b3261e" }}>
          <p style={{ fontSize: 14.5, fontWeight: 650 }}>{error}</p>
          <button type="button" onClick={() => void loadNotifications(true)} className="btn btn-ghost" style={{ marginTop: 10 }}>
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
            borderRadius: 18,
            color: "var(--muted)",
          }}
        >
          <Bell size={32} style={{ margin: "0 auto 12px", opacity: 0.35 }} />
          <h2 style={{ fontSize: 16, fontWeight: 680, color: "var(--ink)", margin: 0 }}>You’re all caught up!</h2>
          <p style={{ fontSize: 13.5, margin: "6px 0 0" }}>
            No {unreadOnly ? "unread " : ""}notifications in {activeCategory === "all" ? "any category" : activeCategory}.
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {items.map((n) => {
            const CatIcon = getCategoryIcon(n.category);
            return (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.is_read) void markOneRead(n.id);
                  if (n.link) router.push(n.link);
                }}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 14,
                  padding: "14px 18px",
                  borderRadius: 16,
                  background: n.is_read ? "var(--surface)" : "var(--bg-soft)",
                  border: `1px solid ${n.is_read ? "var(--line)" : "var(--line-2)"}`,
                  cursor: n.link ? "pointer" : "default",
                  transition: "all 0.15s ease",
                  position: "relative",
                }}
              >
                {/* Avatar or Icon */}
                <div style={{ flexShrink: 0, marginTop: 2 }}>
                  {n.actor ? (
                    <MembershipAvatar
                      tier={n.actor.identityTier ?? "free"}
                      initials={initialsFor(n.actor.displayName ?? n.title)}
                      size={36}
                      fontSize={12}
                      avatarId={n.actor.avatarId}
                      avatarUrl={n.actor.avatarUrl}
                      frameId={n.actor.frameId}
                    />
                  ) : (
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 12,
                        background: "var(--surface)",
                        border: "1px solid var(--line)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "var(--ink-2)",
                      }}
                    >
                      <CatIcon size={18} />
                    </div>
                  )}
                </div>

                {/* Content */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 14.5, fontWeight: n.is_read ? 600 : 700, color: "var(--ink)" }}>
                      {n.title}
                    </span>
                    {!n.is_read && (
                      <span style={{ width: 7, height: 7, borderRadius: 999, background: "var(--blue)", display: "inline-block" }} />
                    )}
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 650,
                        padding: "1px 6px",
                        borderRadius: 6,
                        background: "var(--bg-soft)",
                        color: "var(--muted)",
                        textTransform: "uppercase",
                      }}
                    >
                      {n.category}
                    </span>
                  </div>

                  {n.body && (
                    <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
                      {n.body}
                    </p>
                  )}

                  <span style={{ display: "block", marginTop: 6, fontSize: 11.5, color: "var(--muted)" }}>
                    {new Date(n.created_at).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                {/* Actions */}
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={(e) => void markOneRead(n.id, e)}
                      title="Mark as read"
                      aria-label="Mark as read"
                      style={{
                        background: "none",
                        border: "none",
                        padding: 6,
                        cursor: "pointer",
                        color: "var(--muted)",
                        borderRadius: 8,
                      }}
                    >
                      <Check size={16} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => void dismissOne(n.id, e)}
                    title="Dismiss"
                    aria-label="Dismiss notification"
                    style={{
                      background: "none",
                      border: "none",
                      padding: 6,
                      cursor: "pointer",
                      color: "var(--muted)",
                      borderRadius: 8,
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}

          {hasMore && (
            <div style={{ textAlign: "center", marginTop: 14 }}>
              <button
                type="button"
                onClick={() => {
                  setOffset((prev) => prev + PAGE_SIZE);
                  void loadNotifications(false);
                }}
                disabled={loading}
                className="btn btn-ghost"
                style={{ fontSize: 13.5, padding: "10px 20px" }}
              >
                {loading ? "Loading…" : "Load more notifications"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Preferences Modal */}
      {preferencesOpen && prefs && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Notification Preferences"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(10, 12, 16, 0.6)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreferencesOpen(false);
          }}
        >
          <div
            style={{
              width: "min(520px, 100%)",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 20,
              padding: "24px 26px",
              boxShadow: "0 24px 50px rgba(0,0,0,0.25)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
              <h2 className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
                Notification Preferences
              </h2>
              <button
                type="button"
                onClick={() => setPreferencesOpen(false)}
                style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ margin: "0 0 18px", fontSize: 13.5, color: "var(--muted)", lineHeight: 1.55 }}>
              Choose which notifications you want to receive in FileFlow. Essential security notifications are always delivered.
            </p>

            <div style={{ display: "grid", gap: 14 }}>
              {(["community", "friends", "chat", "sharing", "membership", "account"] as const).map((key) => (
                <label
                  key={key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 14px",
                    borderRadius: 12,
                    background: "var(--bg-soft)",
                    border: "1px solid var(--line)",
                    cursor: "pointer",
                  }}
                >
                  <span style={{ fontSize: 14, fontWeight: 650, textTransform: "capitalize", color: "var(--ink)" }}>
                    {key} Notifications
                  </span>
                  <input
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={(e) => {
                      const updated = { ...prefs, [key]: e.target.checked };
                      void savePreferences(updated);
                    }}
                    disabled={savingPrefs}
                    style={{ accentColor: "var(--blue)", width: 16, height: 16 }}
                  />
                </label>
              ))}

              {/* Security - always locked */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 14px",
                  borderRadius: 12,
                  background: "var(--bg-soft)",
                  border: "1px solid var(--line)",
                  opacity: 0.85,
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 650, color: "var(--ink)" }}>
                  <Lock size={14} style={{ color: "var(--muted)" }} /> Security Alerts (Essential)
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--blue)" }}>Always On</span>
              </div>
            </div>

            {prefNotice && (
              <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--ink-2)", fontWeight: 600 }}>
                {prefNotice}
              </p>
            )}

            <div style={{ marginTop: 22, display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setPreferencesOpen(false)}
                className="btn btn-dark"
                style={{ fontSize: 13.5, padding: "10px 20px" }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
