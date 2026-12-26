"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Search, UserCheck, UserPlus } from "lucide-react";
import {
  fetchCreators, followCreator, unfollowCreator, type Creator,
} from "@/lib/community/client";
import { COMMUNITY_CATEGORY_SUGGESTIONS } from "@/lib/community/policy";
import CreatorAvatar from "./CreatorAvatar";
import VerifiedBadge from "./VerifiedBadge";

const inputStyle = {
  padding: "10px 12px",
  borderRadius: 12,
  border: "1px solid var(--line-2)",
  background: "var(--surface)",
  fontSize: 14,
  color: "var(--ink)",
} as const;

export default function CreatorsView() {
  const [creators, setCreators] = useState<Array<Creator & { followerCount: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [followState, setFollowState] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchCreators(q, category);
      setCreators(res.creators);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t load creators.");
    } finally {
      setLoading(false);
    }
  }, [q, category]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  const toggleFollow = async (c: Creator) => {
    setBusyId(c.id);
    try {
      const current = followState[c.id];
      if (current === "accepted" || current === "pending") {
        await unfollowCreator(c.id);
        setFollowState((m) => ({ ...m, [c.id]: "" }));
      } else {
        const res = await followCreator(c.id);
        setFollowState((m) => ({ ...m, [c.id]: res.status }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Follow action failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 960, marginInline: "auto", display: "grid", gap: 18 }}>
      <header style={{ display: "grid", gap: 4 }}>
        <h1 className="font-display" style={{ margin: 0, fontSize: "clamp(28px,4vw,40px)", fontWeight: 740, letterSpacing: "-0.03em" }}>
          Creators
        </h1>
        <p style={{ margin: 0, fontSize: 14.5, color: "var(--muted)", lineHeight: 1.6, maxWidth: 560 }}>
          Public creator profiles, newest first. Following is always free.
        </p>
      </header>

      <form onSubmit={(e) => { e.preventDefault(); void load(); }} style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="search">
        <label style={{ display: "flex", gap: 8, alignItems: "center", flex: "1 1 220px", ...inputStyle }}>
          <Search size={15} style={{ color: "var(--muted)", flexShrink: 0 }} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name or username…"
            aria-label="Search creators"
            style={{ border: "none", outline: "none", background: "transparent", fontSize: 14, color: "var(--ink)", width: "100%" }}
          />
        </label>
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category" style={inputStyle}>
          <option value="">All categories</option>
          {COMMUNITY_CATEGORY_SUGGESTIONS.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <button type="submit" className="btn btn-dark" style={{ padding: "10px 16px", fontSize: 13.5 }}>Search</button>
      </form>

      {error && (
        <div role="alert" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 13.5, color: "#b3261e" }}>{error}</span>
          <button type="button" className="btn btn-ghost" style={{ padding: "8px 13px", fontSize: 13 }} onClick={() => void load()}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <p style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--muted)", fontSize: 14 }}>
          <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> Finding creators…
        </p>
      ) : creators.length === 0 ? (
        <p style={{ fontSize: 14, color: "var(--muted)" }}>No public creators match that search yet.</p>
      ) : (
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,280px),1fr))" }}>
          {creators.map((c) => {
            const name = c.displayName?.trim() || c.username || "Creator";
            const st = followState[c.id] ?? "";
            return (
              <article key={c.id} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 16, padding: "16px 18px", display: "grid", gap: 8, alignContent: "start" }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0 }}>
                  <Link href={`/app/community/profile/${c.username}`} aria-label={`View ${name}’s profile`} style={{ display: "inline-flex" }}>
                    <CreatorAvatar displayName={c.displayName} username={c.username} avatarUrl={c.avatarUrl} frameId={c.frameId} size={40} />
                  </Link>
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <Link href={`/app/community/profile/${c.username}`} style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 14.5, fontWeight: 700, color: "var(--ink)", textDecoration: "none", maxWidth: "100%" }}>
                      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
                      {c.verifiedCreator && <VerifiedBadge />}
                    </Link>
                    <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>
                      @{c.username} · {c.followerCount} follower{c.followerCount === 1 ? "" : "s"}
                    </span>
                  </span>
                </div>
                {c.creatorCategory && (
                  <span style={{ justifySelf: "start", fontSize: 11.5, fontWeight: 650, color: "var(--muted)", background: "var(--bg-soft)", borderRadius: 999, padding: "3px 9px" }}>
                    {c.creatorCategory}
                  </span>
                )}
                {c.bio && (
                  <p style={{ margin: 0, fontSize: 13, color: "var(--ink-2)", lineHeight: 1.55, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {c.bio}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void toggleFollow(c)}
                  disabled={busyId === c.id}
                  aria-pressed={st === "accepted" || st === "pending"}
                  className={st === "accepted" || st === "pending" ? "btn btn-ghost" : "btn btn-dark"}
                  style={{ padding: "8px 13px", fontSize: 13, justifySelf: "start" }}
                >
                  {busyId === c.id ? (
                    <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />
                  ) : st === "accepted" ? (
                    <><UserCheck size={13} /> Following</>
                  ) : st === "pending" ? (
                    <><UserCheck size={13} /> Request sent</>
                  ) : (
                    <><UserPlus size={13} /> {c.isProfilePublic ? "Follow" : "Request to follow"}</>
                  )}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
