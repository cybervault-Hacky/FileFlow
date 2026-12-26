"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import { initialsFor } from "@/lib/supabase/profile";
import type { IdentityTier } from "@/lib/membership/tiers";

interface NotificationItem {
  id: string;
  type: string;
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

/**
 * Sidebar notifications bell with a dropdown panel fed by REAL
 * notification rows (friend requests/acceptance, messages, shared
 * files, revokes, referral rewards). The badge shows only genuine
 * unread rows; opening the panel marks them read server-side.
 */
export default function NotificationsBell() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { credentials: "same-origin" });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as { notifications: NotificationItem[] } | null;
      if (data) setItems(data.notifications);
    } catch {
      /* panel stays quiet when offline */
    }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => { void load(); }, 30_000);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const unread = items.filter((n) => !n.is_read).length;

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      await load();
      if (unread > 0) {
        try {
          await fetch("/api/notifications/read", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          });
        } catch { /* badge refreshes on next poll */ }
        setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      }
    }
  };

  const go = (n: NotificationItem) => {
    setOpen(false);
    if (n.link) router.push(n.link);
  };

  return (
    <span ref={wrapRef} style={{ position: "relative", flexShrink: 0 }}>
      <button
        onClick={() => void toggle()}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        title="Notifications"
        style={{ width: 36, height: 36, borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--muted)", position: "relative" }}
      >
        <Bell size={16} />
        {unread > 0 && (
          <span style={{ position: "absolute", top: -4, right: -4, minWidth: 17, height: 17, padding: "0 4px", borderRadius: 999, background: "var(--blue)", color: "#fff", fontSize: 10, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
            {unread}
          </span>
        )}
      </button>
      {open && (
        <span
          role="menu" aria-label="Notifications"
          style={{
            position: "absolute", right: 0, bottom: "calc(100% + 10px)", zIndex: 70,
            width: "min(340px, 84vw)", maxHeight: "min(440px, 70dvh)", overflowY: "auto",
            background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 18,
            boxShadow: "0 24px 50px rgba(16,24,40,.18)", padding: 10, display: "block",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 8px 8px" }}>
            <span style={{ fontSize: 13.5, fontWeight: 700 }}>Notifications</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  await fetch("/api/notifications/read", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({}),
                  });
                  setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));
                }}
                style={{ background: "none", border: "none", padding: 0, fontSize: 11.5, fontWeight: 650, color: "var(--blue)", cursor: "pointer" }}
              >
                Mark all read
              </button>
            )}
          </div>
          {items.length ? items.slice(0, 10).map((n) => (
            <button
              key={n.id} onClick={() => go(n)}
              style={{ display: "flex", gap: 10, width: "100%", textAlign: "left", padding: "9px 10px", borderRadius: 12, background: n.is_read ? "transparent" : "var(--bg)", border: 0, cursor: "pointer", color: "inherit", alignItems: "flex-start" }}
            >
              {n.actor && (
                <span style={{ flexShrink: 0, marginTop: 2 }}>
                  <MembershipAvatar
                    tier={n.actor.identityTier ?? "free"}
                    initials={initialsFor(n.actor.displayName ?? n.title)}
                    size={28}
                    fontSize={10}
                    avatarId={n.actor.avatarId}
                    avatarUrl={n.actor.avatarUrl}
                    frameId={n.actor.frameId}
                  />
                </span>
              )}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 13, fontWeight: 650 }}>{n.title}</span>
                {n.body && <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)", marginTop: 2, lineHeight: 1.45 }}>{n.body}</span>}
                <span style={{ display: "block", fontSize: 11, color: "var(--faint)", marginTop: 3 }}>
                  {new Date(n.created_at).toLocaleDateString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                </span>
              </span>
            </button>
          )) : (
            <span style={{ display: "block", padding: "14px 10px 18px", fontSize: 13, color: "var(--muted)", lineHeight: 1.55 }}>
              Nothing yet. Friend requests, messages, shared files and referral rewards will appear here.
            </span>
          )}
          <div style={{ borderTop: "1px solid var(--line)", marginTop: 6, paddingTop: 6, textAlign: "center" }}>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push("/app/notifications");
              }}
              style={{
                background: "none",
                border: "none",
                padding: "6px 8px",
                fontSize: 12,
                fontWeight: 650,
                color: "var(--blue)",
                cursor: "pointer",
                width: "100%",
                borderRadius: 8,
              }}
            >
              View Notification Center →
            </button>
          </div>
        </span>
      )}
    </span>
  );
}
