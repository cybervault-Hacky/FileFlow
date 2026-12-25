"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, MessageCircle, UserPlus, Users } from "lucide-react";
import { fetchFriends, fetchSocialCounts } from "@/lib/social/client";

/**
 * Dashboard "Your people" shortcut: genuine friend/presence/request/
 * message counts with links into Friends and Chat. Renders honest
 * zero states — no fabricated social proof.
 */
export default function FriendsShortcutCard() {
  const [friends, setFriends] = useState(0);
  const [online, setOnline] = useState(0);
  const [pending, setPending] = useState(0);
  const [unread, setUnread] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [f, c] = await Promise.all([fetchFriends(), fetchSocialCounts()]);
      if (!alive) return;
      if (f) {
        setFriends(f.friends.length);
        setOnline(f.friends.filter((p) => p.online).length);
      }
      if (c) {
        setPending(c.pendingRequests);
        setUnread(c.unreadMessages);
      }
      setLoaded(true);
    };
    void load();
    const id = window.setInterval(() => { void load(); }, 30_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  const row: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: 12, padding: "13px 2px",
    textDecoration: "none", color: "inherit",
  };

  return (
    <section aria-label="Friends and chat" style={{ marginTop: 22, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24, padding: "clamp(20px,3vw,26px)" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <h2 className="font-display" style={{ fontSize: 17, fontWeight: 700 }}>Your people</h2>
        <span style={{ fontSize: 12.5, color: "var(--muted)" }}>Friends, requests and private chats</span>
      </div>
      <Link href="/app/friends" style={row}>
        <span style={{ width: 38, height: 38, borderRadius: 12, background: "#eef1ff", color: "#245bff", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Users size={17} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14.5, fontWeight: 650 }}>
            {loaded && friends === 0 ? "Find your first friend" : `${friends} friend${friends === 1 ? "" : "s"}`}
            {pending > 0 && <span style={{ marginLeft: 8, fontSize: 11.5, fontWeight: 700, color: "var(--blue)" }}>{pending} request{pending === 1 ? "" : "s"} waiting</span>}
          </span>
          <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>
            {friends > 0 ? `${online} online now` : "Search by username and send a request"}
          </span>
        </span>
        <ArrowUpRight size={16} color="var(--muted)" />
      </Link>
      <Link href="/app/chat" style={{ ...row, borderTop: "1px solid var(--line)" }}>
        <span style={{ width: 38, height: 38, borderRadius: 12, background: "#e8f6ff", color: "#0277bd", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><MessageCircle size={17} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14.5, fontWeight: 650 }}>
            Chat
            {unread > 0 && <span style={{ marginLeft: 8, fontSize: 11.5, fontWeight: 700, color: "var(--blue)" }}>{unread} unread</span>}
          </span>
          <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>Private messages and shared files</span>
        </span>
        <ArrowUpRight size={16} color="var(--muted)" />
      </Link>
      <Link href="/app/friends" className="btn btn-ghost" style={{ marginTop: 10, padding: "10px 16px", fontSize: 13 }}>
        <UserPlus size={14} /> Find friends
      </Link>
    </section>
  );
}
