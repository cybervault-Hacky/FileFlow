"use client";
import { motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Ban, Check, Loader2, MessageCircle, RefreshCw, Search, Share2, UserMinus, UserPlus, X,
} from "lucide-react";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import { initialsFor } from "@/lib/supabase/profile";
import {
  blockUser, cancelFriendRequest, fetchFriends, removeFriend, respondFriendRequest,
  searchUsers, sendFriendRequest, unblockUser, type FriendsData, type SocialProfile,
} from "@/lib/social/client";

const cardStyle: React.CSSProperties = {
  marginTop: 22, background: "var(--surface)", border: "1px solid var(--line)",
  borderRadius: 24, padding: "clamp(20px,3vw,26px)",
};
const smallBtn: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 13px",
  borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)",
  fontSize: 12.5, fontWeight: 600, color: "var(--ink-2)", cursor: "pointer",
};

function PersonRow({
  person, actions,
}: {
  person: SocialProfile;
  actions?: React.ReactNode;
}) {
  const name = person.displayName?.trim() || person.username || "FileFlow user";
  const statusColor =
    person.presenceStatus === "online" ? "#10b981" :
    person.presenceStatus === "away" ? "#f59e0b" :
    person.presenceStatus === "busy" ? "#ef4444" :
    person.presenceStatus === "dnd" ? "#dc2626" :
    person.online ? "#10b981" : null;

  return (
    <li style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", flexWrap: "wrap" }}>
      <span style={{ position: "relative", flexShrink: 0 }}>
        <MembershipAvatar tier={person.identityTier} initials={initialsFor(name)} size={40} fontSize={13} avatarId={person.avatarId} avatarUrl={person.avatarUrl} frameId={person.frameId} />
        {statusColor && (
          <span aria-label={person.presenceStatus || "Online"} title={person.presenceStatus || "Online"} style={{ position: "absolute", right: -1, bottom: -1, width: 11, height: 11, borderRadius: 999, background: statusColor, border: "2px solid var(--surface)" }} />
        )}
      </span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "block", fontSize: 14.5, fontWeight: 650, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
        <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>
          {person.username ? `@${person.username}` : "No username yet"} · {person.customStatus ? `“${person.customStatus}” · ` : ""}{person.presenceStatus ?? (person.online ? "Online" : "Offline")}
        </span>
      </span>
      {actions}
    </li>
  );
}

export default function FriendsClient() {
  const [data, setData] = useState<FriendsData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SocialProfile[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    const next = await fetchFriends();
    if (next) {
      setData(next);
      setState("ready");
    } else {
      setState("error");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const friendIds = new Set(data?.friends.map((f) => f.id) ?? []);
  const outgoingIds = new Set(data?.outgoing.map((f) => f.id) ?? []);
  const blockedIds = new Set(data?.blocked.map((f) => f.id) ?? []);

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = query.trim();
    if (q.length < 2) { setResults([]); return; }
    setSearching(true);
    const found = await searchUsers(q);
    setResults(found);
    setSearching(false);
  };

  const act = async (id: string, fn: () => Promise<boolean>, doneMsg: string) => {
    setBusyId(id);
    const ok = await fn();
    setBusyId(null);
    if (ok) {
      setNotice(doneMsg);
      await load();
    } else {
      setNotice("That didn’t work — please try again.");
    }
  };

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 860, marginInline: "auto" }}>
      <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
        <h1 className="font-display" style={{ fontSize: "clamp(30px,4vw,44px)", fontWeight: 740, letterSpacing: "-0.035em", lineHeight: 1.05 }}>
          Friends
        </h1>
        <p style={{ marginTop: 10, fontSize: 14.5, color: "var(--muted)", maxWidth: 560, lineHeight: 1.6 }}>
          Find people by username, send a request, then chat and share files privately — only between accepted friends.
        </p>
      </motion.div>

      {notice && (
        <p role="status" style={{ marginTop: 16, fontSize: 13.5, fontWeight: 600, color: "#0b6e4c", background: "#e6f6ef", borderRadius: 12, padding: "10px 14px" }}>{notice}</p>
      )}

      <section aria-label="Find people" style={cardStyle}>
        <h2 className="font-display" style={{ fontSize: 17, fontWeight: 700 }}>Find people</h2>
        <form onSubmit={(e) => void runSearch(e)} style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by username or display name (min. 2 characters)"
            aria-label="Search by username or display name"
            style={{ flex: 1, minWidth: 220, padding: "12px 15px", borderRadius: 13, border: "1px solid var(--line)", background: "var(--bg)", fontSize: 14.5, color: "var(--ink)" }}
          />
          <button type="submit" className="btn btn-dark" disabled={searching || query.trim().length < 2} style={{ padding: "12px 18px", fontSize: 14 }}>
            {searching ? <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> : <Search size={16} />} Search
          </button>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </form>
        {results !== null && (
          results.length ? (
            <ul style={{ marginTop: 10, listStyle: "none", padding: 0 }}>
              {results.map((p) => (
                <PersonRow
                  key={p.id}
                  person={p}
                  actions={blockedIds.has(p.id) ? (
                    <span style={{ fontSize: 12.5, color: "var(--faint)" }}>Blocked</span>
                  ) : friendIds.has(p.id) ? (
                    <span style={{ fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>Friends</span>
                  ) : outgoingIds.has(p.id) ? (
                    <span style={{ fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>Request sent</span>
                  ) : (
                    <button style={smallBtn} disabled={busyId === p.id} onClick={() => void act(p.id, () => sendFriendRequest(p.id), "Friend request sent.")}>
                      <UserPlus size={14} /> {busyId === p.id ? "Sending…" : "Add friend"}
                    </button>
                  )}
                />
              ))}
            </ul>
          ) : (
            <p style={{ marginTop: 14, fontSize: 14, color: "var(--muted)" }}>
              {query.trim().length >= 2 ? "No matching users found. Double-check the spelling — only registered FileFlow usernames and display names are searchable." : "Type at least 2 characters to search."}
            </p>
          )
        )}
      </section>

      {state === "loading" && (
        <p role="status" style={{ marginTop: 22, display: "flex", gap: 10, alignItems: "center", color: "var(--muted)", fontSize: 14.5 }}>
          <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} /> Loading your friends…
        </p>
      )}
      {state === "error" && (
        <p role="alert" style={{ marginTop: 22, fontSize: 14, color: "var(--muted)", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          We couldn’t load your friends right now.
          <button onClick={() => void load()} className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }}><RefreshCw size={14} /> Retry</button>
        </p>
      )}

      {state === "ready" && data && (
        <>
          <section aria-label="Incoming friend requests" style={cardStyle}>
            <h2 className="font-display" style={{ fontSize: 17, fontWeight: 700 }}>Incoming requests</h2>
            {data.incoming.length ? (
              <ul style={{ marginTop: 8, listStyle: "none", padding: 0 }}>
                {data.incoming.map((p) => (
                  <PersonRow key={p.id} person={p} actions={
                    <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button style={{ ...smallBtn, background: "var(--ink)", color: "#fff", borderColor: "var(--ink)" }} disabled={busyId === p.id} onClick={() => void act(p.id, () => respondFriendRequest(p.id, "accept"), "You’re now friends.")}>
                        <Check size={14} /> Accept
                      </button>
                      <button style={smallBtn} disabled={busyId === p.id} onClick={() => void act(p.id, () => respondFriendRequest(p.id, "decline"), "Request declined.")}>
                        <X size={14} /> Decline
                      </button>
                    </span>
                  } />
                ))}
              </ul>
            ) : (
              <p style={{ marginTop: 10, fontSize: 14, color: "var(--muted)" }}>No incoming requests. Share your username so friends can find you.</p>
            )}
          </section>

          <section aria-label="Outgoing friend requests" style={cardStyle}>
            <h2 className="font-display" style={{ fontSize: 17, fontWeight: 700 }}>Outgoing requests</h2>
            {data.outgoing.length ? (
              <ul style={{ marginTop: 8, listStyle: "none", padding: 0 }}>
                {data.outgoing.map((p) => (
                  <PersonRow key={p.id} person={p} actions={
                    <button style={smallBtn} disabled={busyId === p.id} onClick={() => void act(p.id, () => cancelFriendRequest(p.id), "Request cancelled.")}>
                      <X size={14} /> Cancel
                    </button>
                  } />
                ))}
              </ul>
            ) : (
              <p style={{ marginTop: 10, fontSize: 14, color: "var(--muted)" }}>No outgoing requests waiting.</p>
            )}
          </section>

          <section aria-label="Your friends" style={cardStyle}>
            <h2 className="font-display" style={{ fontSize: 17, fontWeight: 700 }}>Your friends</h2>
            {data.friends.length ? (
              <ul style={{ marginTop: 8, listStyle: "none", padding: 0 }}>
                {data.friends.map((p) => (
                  <PersonRow key={p.id} person={p} actions={
                    <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <Link href={`/app/chat/${p.id}`} style={smallBtn}><MessageCircle size={14} /> Message</Link>
                      <Link href={`/app/chat/${p.id}?share=1`} style={smallBtn}><Share2 size={14} /> Share file</Link>
                      <button style={smallBtn} disabled={busyId === p.id} onClick={() => void act(p.id, () => removeFriend(p.id), "Friend removed.")}>
                        <UserMinus size={14} /> Remove
                      </button>
                      <button style={smallBtn} disabled={busyId === p.id} onClick={() => void act(p.id, () => blockUser(p.id), "User blocked. They can’t message or share files with you.")}>
                        <Ban size={14} /> Block
                      </button>
                    </span>
                  } />
                ))}
              </ul>
            ) : (
              <p style={{ marginTop: 10, fontSize: 14, color: "var(--muted)" }}>No friends yet. Search above and send your first request.</p>
            )}
          </section>

          {data.blocked.length > 0 && (
            <section aria-label="Blocked users" style={cardStyle}>
              <h2 className="font-display" style={{ fontSize: 17, fontWeight: 700 }}>Blocked</h2>
              <ul style={{ marginTop: 8, listStyle: "none", padding: 0 }}>
                {data.blocked.map((p) => (
                  <PersonRow key={p.id} person={p} actions={
                    <button style={smallBtn} disabled={busyId === p.id} onClick={() => void act(p.id, () => unblockUser(p.id), "User unblocked.")}>
                      Unblock
                    </button>
                  } />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}
