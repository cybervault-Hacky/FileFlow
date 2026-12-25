"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Compass, Loader2, Plus, RefreshCw, Search, Users } from "lucide-react";
import { fetchFeed, type Post } from "@/lib/community/client";
import { COMMUNITY_CATEGORY_SUGGESTIONS } from "@/lib/community/policy";
import Composer from "./Composer";
import PostCard from "./PostCard";

const inputStyle = {
  padding: "10px 12px",
  borderRadius: 12,
  border: "1px solid var(--line-2)",
  background: "var(--surface)",
  fontSize: 14,
  color: "var(--ink)",
} as const;

export default function FeedView({ mode }: { mode: "following" | "explore" }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<"newest" | "useful">("newest");
  const [offset, setOffset] = useState(0);
  const [busyMore, setBusyMore] = useState(false);
  const [composing, setComposing] = useState(false);

  const load = useCallback(
    async (reset: boolean) => {
      if (reset) setLoading(true);
      setError(null);
      try {
        const res = await fetchFeed({
          mode,
          q: mode === "explore" ? q : undefined,
          category: mode === "explore" ? category : undefined,
          sort: mode === "explore" ? sort : "newest",
          offset: reset ? 0 : offset,
          limit: 12,
        });
        setPosts((prev) => (reset ? res.posts : [...prev, ...res.posts]));
        setOffset((prev) => (reset ? res.posts.length : prev + res.posts.length));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn’t load the feed.");
      } finally {
        setLoading(false);
      }
    },
    [mode, q, category, sort, offset]
  );

  useEffect(() => {
    void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, category, sort]);

  const tabStyle = (active: boolean): React.CSSProperties => ({
    display: "inline-flex",
    gap: 6,
    alignItems: "center",
    padding: "9px 14px",
    borderRadius: 999,
    border: "1px solid var(--line)",
    background: active ? "var(--ink)" : "var(--surface)",
    color: active ? "#fff" : "var(--ink-2)",
    fontSize: 13,
    fontWeight: 650,
    textDecoration: "none",
  });

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 860, marginInline: "auto", display: "grid", gap: 18 }}>
      <header style={{ display: "grid", gap: 4 }}>
        <h1 className="font-display" style={{ margin: 0, fontSize: "clamp(28px,4vw,40px)", fontWeight: 740, letterSpacing: "-0.03em" }}>
          Community
        </h1>
        <p style={{ margin: 0, fontSize: 14.5, color: "var(--muted)", lineHeight: 1.6, maxWidth: 560 }}>
          Workflows, resources, and practical know-how from FileFlow creators — free for everyone, always.
        </p>
      </header>

      <nav aria-label="Community sections" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <Link href="/app/community" style={tabStyle(mode === "following")} aria-current={mode === "following" ? "page" : undefined}>
          <Users size={14} /> Following
        </Link>
        <Link href="/app/community/explore" style={tabStyle(mode === "explore")} aria-current={mode === "explore" ? "page" : undefined}>
          <Compass size={14} /> Explore
        </Link>
        <Link href="/app/community/creators" style={tabStyle(false)}>Creators</Link>
        <Link href="/app/community/saved" style={tabStyle(false)}>Saved</Link>
        <button type="button" className="btn btn-blue" style={{ marginLeft: "auto", padding: "9px 15px", fontSize: 13 }} onClick={() => setComposing((v) => !v)}>
          <Plus size={15} /> New post
        </button>
      </nav>

      {composing && (
        <Composer
          onCancel={() => setComposing(false)}
          onDone={(post) => {
            setComposing(false);
            if (post.status === "published") {
              setPosts((prev) => [post, ...prev.filter((p) => p.id !== post.id)]);
            }
          }}
        />
      )}

      {mode === "explore" && (
        <form
          onSubmit={(e) => { e.preventDefault(); void load(true); }}
          style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
          role="search"
        >
          <label style={{ display: "flex", gap: 8, alignItems: "center", flex: "1 1 220px", ...inputStyle }}>
            <Search size={15} style={{ color: "var(--muted)", flexShrink: 0 }} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search posts…"
              aria-label="Search posts"
              style={{ border: "none", outline: "none", background: "transparent", fontSize: 14, color: "var(--ink)", width: "100%" }}
            />
          </label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category" style={inputStyle}>
            <option value="">All categories</option>
            {COMMUNITY_CATEGORY_SUGGESTIONS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as "newest" | "useful")} aria-label="Sort posts" style={inputStyle}>
            <option value="newest">Newest first</option>
            <option value="useful">Most useful (likes + saves)</option>
          </select>
          <button type="submit" className="btn btn-dark" style={{ padding: "10px 16px", fontSize: 13.5 }}>Search</button>
        </form>
      )}

      {loading ? (
        <p style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--muted)", fontSize: 14 }}>
          <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> Loading {mode === "following" ? "your following feed" : "explore"}…
        </p>
      ) : error ? (
        <div role="alert" style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 16, padding: "22px", display: "grid", gap: 10, justifyItems: "start" }}>
          <p style={{ margin: 0, fontSize: 14, color: "#b3261e" }}>{error}</p>
          <button type="button" className="btn btn-ghost" style={{ padding: "9px 14px", fontSize: 13 }} onClick={() => void load(true)}>
            <RefreshCw size={14} /> Try again
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 16, padding: "30px 22px", textAlign: "center", display: "grid", gap: 10, justifyItems: "center" }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>
            {mode === "following" ? "Nothing here yet" : "No posts found"}
          </p>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, maxWidth: 420 }}>
            {mode === "following"
              ? "Follow creators and their newest posts will appear here, in chronological order."
              : "Try a different search or category — new resources are published every day."}
          </p>
          <Link href="/app/community/creators" className="btn btn-dark" style={{ padding: "10px 16px", fontSize: 13.5, textDecoration: "none" }}>
            Discover creators
          </Link>
        </div>
      ) : (
        <>
          {posts.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
          {posts.length >= 12 && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: "11px 18px", fontSize: 13.5, justifySelf: "center" }}
              disabled={busyMore}
              onClick={async () => {
                setBusyMore(true);
                try { await load(false); } finally { setBusyMore(false); }
              }}
            >
              {busyMore ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : null}
              Load more
            </button>
          )}
        </>
      )}
    </main>
  );
}
