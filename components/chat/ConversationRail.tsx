"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { MessageCircle, RefreshCw, Search, UserPlus, X } from "lucide-react";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import { initialsFor } from "@/lib/supabase/profile";
import { formatTime, type ConversationSummary } from "@/lib/social/chatClient";

function rowTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return formatTime(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}

/** Skeleton conversation rows shown while the list loads. */
export function RailSkeleton() {
  return (
    <div className="ffchat-rail-list" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px" }}>
          <div className="ffchat-skel" style={{ width: 44, height: 44, borderRadius: 999, flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 7 }}>
            <div className="ffchat-skel" style={{ height: 12, width: `${62 - i * 6}%` }} />
            <div className="ffchat-skel" style={{ height: 10, width: `${84 - i * 5}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Conversation list rail: search + rows with presence, previews, and
 * unread badges. Purely presentational — data and loading state come
 * from the page (chatClient fetchers). Used by Chat home and beside
 * the open thread on wider screens.
 */
export default function ConversationRail({
  conversations,
  state,
  activePeerId,
  onRetry,
}: {
  conversations: ConversationSummary[] | null;
  state: "loading" | "ready" | "error";
  activePeerId?: string | null;
  onRetry: () => void;
}) {
  const [q, setQ] = useState("");

  const filtered = useMemo(() => {
    const list = conversations ?? [];
    const needle = q.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((c) => {
      const peer = c.peer;
      const name = (peer?.displayName?.trim() || peer?.username || "").toLowerCase();
      const username = (peer?.username || "").toLowerCase();
      const preview = (c.lastMessage?.preview || "").toLowerCase();
      return name.includes(needle) || username.includes(needle) || preview.includes(needle);
    });
  }, [conversations, q]);

  return (
    <div className="ffchat-rail">
      <div className="ffchat-rail-head">
        <div>
          <p className="ffchat-rail-title">Conversations</p>
          <p className="ffchat-rail-sub">Private 1:1 chats with your friends</p>
        </div>
        <div className="ffchat-search" role="search">
          <Search size={16} aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
          />
          {q && (
            <button type="button" className="ffchat-search-clear" onClick={() => setQ("")} aria-label="Clear search">
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {state === "loading" && (
        <>
          <RailSkeleton />
          <span className="ffchat-sr" role="status">Loading conversations…</span>
        </>
      )}

      {state === "error" && (
        <div className="ffchat-empty" role="alert">
          <p style={{ fontSize: 13.5 }}>We couldn’t load your conversations right now.</p>
          <button type="button" onClick={onRetry} className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {state === "ready" && filtered.length === 0 && (
        q.trim() ? (
          <div className="ffchat-empty">
            <p style={{ fontSize: 13.5 }}>No conversations match “{q.trim()}”.</p>
            <button type="button" onClick={() => setQ("")} className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }}>
              Clear search
            </button>
          </div>
        ) : (
          <div className="ffchat-empty">
            <MessageCircle size={26} aria-hidden />
            <p style={{ fontSize: 13.5, lineHeight: 1.55 }}>
              No conversations yet — add a friend first, then your chats will appear here.
            </p>
            <Link href="/app/friends" className="btn btn-dark" style={{ padding: "9px 15px", fontSize: 13, textDecoration: "none" }}>
              <UserPlus size={14} /> Find friends
            </Link>
          </div>
        )
      )}

      {state === "ready" && filtered.length > 0 && (
        <nav className="ffchat-rail-list" aria-label="Conversations">
          {filtered.map((c) => {
            const peer = c.peer;
            const name = peer?.displayName?.trim() || peer?.username || "Friend";
            const active = Boolean(activePeerId && peer?.id === activePeerId);
            const unread = c.unread > 0;
            return (
              <Link
                key={peer?.id ?? name}
                href={`/app/chat/${peer?.id ?? ""}`}
                className={`ffchat-row${active ? " ffchat-row--active" : ""}`}
                aria-current={active ? "page" : undefined}
                aria-label={unread ? `${name}, ${c.unread} unread message${c.unread === 1 ? "" : "s"}` : name}
              >
                <span style={{ position: "relative", flexShrink: 0 }}>
                  <MembershipAvatar tier={peer?.identityTier ?? "free"} initials={initialsFor(name)} size={44} fontSize={14} avatarId={peer?.avatarId} avatarUrl={peer?.avatarUrl} frameId={peer?.frameId} />
                  {peer?.online && <span className="ffchat-dot" aria-hidden="true" />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className={`ffchat-row-name${unread ? " ffchat-row-name--unread" : ""}`}>{name}</span>
                  <span className={`ffchat-row-preview${unread ? " ffchat-row-preview--unread" : ""}`}>
                    {c.lastMessage ? c.lastMessage.preview || "…" : "Start the conversation"}
                  </span>
                </span>
                <span className="ffchat-row-side">
                  {c.lastMessage && (
                    <span className={`ffchat-row-time${unread ? " ffchat-row-time--unread" : ""}`}>{rowTime(c.lastMessage.at)}</span>
                  )}
                  {unread && <span className="ffchat-badge">{c.unread}</span>}
                </span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
