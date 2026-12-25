"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Bookmark, Globe, Loader2, Lock, Plus, RefreshCw, Trash2, X } from "lucide-react";
import {
  createCollection, deleteCollection, fetchBookmarks, fetchCollection,
  fetchCollections, removeCollectionItem, updateCollection,
  type Collection, type Post,
} from "@/lib/community/client";
import PostCard from "./PostCard";

const inputStyle = {
  padding: "10px 12px",
  borderRadius: 12,
  border: "1px solid var(--line-2)",
  background: "var(--surface)",
  fontSize: 14,
  color: "var(--ink)",
} as const;

export default function SavedView() {
  const [tab, setTab] = useState<"bookmarks" | "collections">("bookmarks");
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [collections, setCollections] = useState<Collection[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openPosts, setOpenPosts] = useState<Post[]>([]);
  const [openMeta, setOpenMeta] = useState<{ title: string; isPublic: boolean } | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newPublic, setNewPublic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadBookmarks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBookmarks();
      setPosts(res.posts);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t load your saved posts.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCollections = useCallback(async () => {
    try {
      const res = await fetchCollections();
      setCollections(res.collections);
    } catch {
      /* collections card shows its own empty state */
    }
  }, []);

  useEffect(() => {
    void loadBookmarks();
    void loadCollections();
  }, [loadBookmarks, loadCollections]);

  const openCollection = async (id: string) => {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setBusy(true);
    try {
      const res = await fetchCollection(id);
      setOpenId(id);
      setOpenMeta({ title: res.collection.title, isPublic: res.collection.isPublic });
      setOpenPosts(res.posts);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Couldn’t open that collection.");
    } finally {
      setBusy(false);
    }
  };

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const tabBtn = (active: boolean): React.CSSProperties => ({
    padding: "9px 15px",
    borderRadius: 999,
    border: "1px solid var(--line)",
    background: active ? "var(--ink)" : "var(--surface)",
    color: active ? "#fff" : "var(--ink-2)",
    fontSize: 13,
    fontWeight: 650,
    cursor: "pointer",
  });

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 860, marginInline: "auto", display: "grid", gap: 18 }}>
      <header style={{ display: "grid", gap: 4 }}>
        <h1 className="font-display" style={{ margin: 0, fontSize: "clamp(28px,4vw,40px)", fontWeight: 740, letterSpacing: "-0.03em" }}>
          Saved
        </h1>
        <p style={{ margin: 0, fontSize: 14.5, color: "var(--muted)" }}>
          Your private bookmarks and collections. Only you can see your bookmarks.
        </p>
      </header>

      <nav aria-label="Saved sections" style={{ display: "flex", gap: 8 }}>
        <button type="button" style={tabBtn(tab === "bookmarks")} onClick={() => setTab("bookmarks")} aria-pressed={tab === "bookmarks"}>
          Bookmarks
        </button>
        <button type="button" style={tabBtn(tab === "collections")} onClick={() => setTab("collections")} aria-pressed={tab === "collections"}>
          Collections
        </button>
      </nav>

      {notice && (
        <p role="status" style={{ margin: 0, fontSize: 13, color: "var(--ink-2)", background: "var(--bg-soft)", border: "1px solid var(--line)", borderRadius: 12, padding: "10px 13px" }}>
          {notice}
        </p>
      )}

      {tab === "bookmarks" && (
        loading ? (
          <p style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--muted)", fontSize: 14 }}>
            <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> Loading saved posts…
          </p>
        ) : error ? (
          <div role="alert" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 13.5, color: "#b3261e" }}>{error}</span>
            <button type="button" className="btn btn-ghost" style={{ padding: "8px 13px", fontSize: 13 }} onClick={() => void loadBookmarks()}>
              <RefreshCw size={13} /> Retry
            </button>
          </div>
        ) : posts.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: "var(--muted)", lineHeight: 1.6 }}>
            Nothing saved yet. Tap <strong>Save</strong> on any post to keep it here.{" "}
            <Link href="/app/community/explore" style={{ color: "var(--blue)", fontWeight: 650 }}>Explore posts</Link>
          </p>
        ) : (
          posts.map((p) => <PostCard key={p.id} post={p} />)
        )
      )}

      {tab === "collections" && (
        <div style={{ display: "grid", gap: 14 }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                await createCollection({ title: newTitle, description: newDesc, isPublic: newPublic });
                setNewTitle("");
                setNewDesc("");
                setNewPublic(false);
                await loadCollections();
              });
            }}
            style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 16, padding: "16px 18px", display: "grid", gap: 10 }}
          >
            <p style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>New collection</p>
            <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Collection title" aria-label="Collection title" required style={inputStyle} />
            <input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Short description (optional)" aria-label="Collection description" style={inputStyle} />
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, color: "var(--ink-2)" }}>
              <input type="checkbox" checked={newPublic} onChange={(e) => setNewPublic(e.target.checked)} />
              Public collection (anyone can view it)
            </label>
            <button type="submit" className="btn btn-dark" style={{ padding: "10px 15px", fontSize: 13.5, justifySelf: "start" }} disabled={busy}>
              <Plus size={14} /> Create collection
            </button>
          </form>

          {collections.length === 0 ? (
            <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>No collections yet — create one above, then add posts from their pages.</p>
          ) : (
            collections.map((col) => (
              <div key={col.id} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 16, padding: "14px 18px", display: "grid", gap: 8 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ flex: 1, minWidth: 160 }}>
                    <span style={{ display: "block", fontSize: 15, fontWeight: 700 }}>{col.title}</span>
                    <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>
                      {col.itemCount} item{col.itemCount === 1 ? "" : "s"} · {col.isPublic ? "Public" : "Private"}
                    </span>
                  </span>
                  <button type="button" className="btn btn-ghost" style={{ padding: "8px 13px", fontSize: 12.5 }} onClick={() => void openCollection(col.id)} aria-expanded={openId === col.id}>
                    {openId === col.id ? "Close" : "View"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: "8px 13px", fontSize: 12.5 }}
                    onClick={() =>
                      void act(async () => {
                        await updateCollection(col.id, { isPublic: !col.isPublic });
                        await loadCollections();
                        if (openId === col.id) setOpenMeta((m) => (m ? { ...m, isPublic: !m.isPublic } : m));
                      })
                    }
                  >
                    {col.isPublic ? <><Lock size={13} /> Make private</> : <><Globe size={13} /> Make public</>}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: "8px 13px", fontSize: 12.5, color: confirmDeleteId === col.id ? "#fff" : "#b42318", background: confirmDeleteId === col.id ? "#b42318" : undefined }}
                    onClick={() =>
                      void (async () => {
                        if (confirmDeleteId !== col.id) { setConfirmDeleteId(col.id); return; }
                        await act(async () => {
                          await deleteCollection(col.id);
                          setConfirmDeleteId(null);
                          if (openId === col.id) setOpenId(null);
                          await loadCollections();
                        });
                      })()
                    }
                  >
                    <Trash2 size={13} /> {confirmDeleteId === col.id ? "Tap again to delete" : "Delete"}
                  </button>
                </div>
                {col.description && <p style={{ margin: 0, fontSize: 13, color: "var(--ink-2)" }}>{col.description}</p>}
                {openId === col.id && openMeta && (
                  <div style={{ display: "grid", gap: 10, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                    {openPosts.length === 0 ? (
                      <p style={{ margin: 0, fontSize: 13.5, color: "var(--muted)" }}>This collection is empty. Open a post and use “Add to collection”.</p>
                    ) : (
                      openPosts.map((p) => (
                        <div key={p.id} style={{ display: "grid", gap: 6 }}>
                          <PostCard post={p} />
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: "7px 12px", fontSize: 12.5, justifySelf: "start", color: "#b42318" }}
                            onClick={() =>
                              void act(async () => {
                                await removeCollectionItem(col.id, p.id);
                                setOpenPosts((prev) => prev.filter((x) => x.id !== p.id));
                                await loadCollections();
                              })
                            }
                          >
                            <X size={13} /> Remove from collection
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      <p style={{ margin: 0, fontSize: 12.5, color: "var(--faint)", display: "flex", gap: 6, alignItems: "center" }}>
        <Bookmark size={13} /> Bookmarks are never public. Public collections show only posts visible to each viewer.
      </p>
    </main>
  );
}
