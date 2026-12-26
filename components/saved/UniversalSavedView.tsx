"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Bookmark,
  Search,
  Plus,
  Folder,
  Layers,
  Globe,
  Trash2,
  ExternalLink,
  Sparkles,
  ArrowUpDown,
  Lock,
  Eye,
  FileText,
  Image as ImageIcon,
  Zap,
  X,
  AlertCircle,
  FolderPlus,
  Copy,
  Share2,
  Check,
} from "lucide-react";
import type { UserBookmarkItem } from "@/app/api/bookmarks/route";
import { COVER_PRESETS, coverPresetById } from "@/lib/community/covers";

interface Collection {
  id: string;
  title: string;
  description: string | null;
  isPublic: boolean;
  coverPreset?: string;
  coverUrl?: string | null;
  itemCount: number;
}

export default function UniversalSavedView() {
  const router = useRouter();
  const [bookmarks, setBookmarks] = useState<UserBookmarkItem[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [query, setQuery] = useState("");
  const [selectedType, setSelectedType] = useState<"all" | "tool" | "post" | "workflow" | "resource">("all");
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<"recent" | "title">("recent");

  // New collection modal state
  const [newCollectionOpen, setNewCollectionOpen] = useState(false);
  const [colTitle, setColTitle] = useState("");
  const [colDesc, setColDesc] = useState("");
  const [colPublic, setColPublic] = useState(false);
  const [colCoverPreset, setColCoverPreset] = useState("midnight");
  const [colBusy, setColBusy] = useState(false);
  const [colError, setColError] = useState<string | null>(null);

  // Duplicate & share state
  const [dupBusy, setDupBusy] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  // Assign to collection modal state
  const [assigningBookmark, setAssigningBookmark] = useState<UserBookmarkItem | null>(null);

  // Load collections
  const loadCollections = useCallback(async () => {
    try {
      const res = await fetch("/api/community/collections", { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        setCollections((data.collections ?? []) as Collection[]);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // Load bookmarks
  const loadBookmarks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        sort: sortOrder,
      });
      if (selectedType !== "all") params.set("type", selectedType);
      if (selectedCollectionId) params.set("collectionId", selectedCollectionId);
      if (query.trim()) params.set("q", query.trim());

      const res = await fetch(`/api/bookmarks?${params.toString()}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error("Failed to load saved items");
      const data = await res.json();
      setBookmarks((data.bookmarks ?? []) as UserBookmarkItem[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading saved items");
    } finally {
      setLoading(false);
    }
  }, [selectedType, selectedCollectionId, sortOrder, query]);

  useEffect(() => {
    void loadCollections();
  }, [loadCollections]);

  useEffect(() => {
    void loadBookmarks();
  }, [loadBookmarks]);

  // Remove bookmark
  const removeBookmark = async (id: string) => {
    try {
      await fetch("/api/bookmarks", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      setBookmarks((prev) => prev.filter((b) => b.id !== id));
      void loadCollections();
    } catch {
      /* ignore */
    }
  };

  // Create collection
  const createCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colTitle.trim()) return;
    setColBusy(true);
    setColError(null);
    try {
      const res = await fetch("/api/community/collections", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: colTitle.trim(),
          description: colDesc.trim() || undefined,
          isPublic: colPublic,
          coverPreset: colCoverPreset,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Failed to create collection");

      setNewCollectionOpen(false);
      setColTitle("");
      setColDesc("");
      setColPublic(false);
      setColCoverPreset("midnight");
      void loadCollections();
    } catch (err) {
      setColError(err instanceof Error ? err.message : "Could not create collection");
    } finally {
      setColBusy(false);
    }
  };

  // Duplicate collection
  const duplicateCollection = async (collectionId: string) => {
    setDupBusy(true);
    try {
      const res = await fetch(`/api/community/collections/${collectionId}/duplicate`, {
        method: "POST",
        credentials: "same-origin",
      });
      if (res.ok) {
        const data = await res.json();
        await loadCollections();
        if (data.collection?.id) {
          setSelectedCollectionId(data.collection.id);
        }
      }
    } catch {
      /* non-blocking */
    } finally {
      setDupBusy(false);
    }
  };

  // Share collection link
  const shareCollection = async (col: Collection) => {
    const url = `${window.location.origin}/app/saved?collectionId=${col.id}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${col.title} | FileFlow Collection`,
          text: col.description || `Check out ${col.title} on FileFlow`,
          url,
        });
        return;
      } catch {
        /* fallback to copy */
      }
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    }
  };

  // Assign to collection
  const assignToCollection = async (bookmarkId: string, collectionId: string | null) => {
    try {
      await fetch("/api/bookmarks", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: bookmarkId, collectionId }),
      });
      setBookmarks((prev) =>
        prev.map((b) => (b.id === bookmarkId ? { ...b, collectionId } : b))
      );
      setAssigningBookmark(null);
      void loadCollections();
    } catch {
      /* ignore */
    }
  };

  const getItemIcon = (type: string) => {
    switch (type) {
      case "tool":
        return Layers;
      case "workflow":
        return Zap;
      case "resource":
        return FileText;
      default:
        return Globe;
    }
  };

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 20px 80px" }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
          marginBottom: 26,
        }}
      >
        <div>
          <h1 className="font-display" style={{ fontSize: 28, fontWeight: 720, margin: 0, letterSpacing: "-0.02em" }}>
            Saved Items &amp; Bookmarks
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 14.5, color: "var(--muted)" }}>
            A centralized hub for your favorite tools, community workflows, resources, and custom collections.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setNewCollectionOpen(true)}
          className="btn btn-dark"
          style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13.5, padding: "10px 18px" }}
        >
          <FolderPlus size={16} /> New Collection
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 14,
          marginBottom: 22,
        }}
      >
        {/* Type Filter Pills */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[
            { key: "all", label: "All Items" },
            { key: "tool", label: "Favorite Tools" },
            { key: "workflow", label: "Workflows" },
            { key: "resource", label: "Resources" },
            { key: "post", label: "Discussions" },
          ].map((t) => {
            const active = selectedType === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setSelectedType(t.key as typeof selectedType)}
                style={{
                  padding: "7px 15px",
                  borderRadius: 999,
                  fontSize: 13,
                  fontWeight: active ? 650 : 550,
                  background: active ? "var(--ink)" : "var(--surface)",
                  color: active ? "var(--surface)" : "var(--ink-2)",
                  border: `1px solid ${active ? "var(--ink)" : "var(--line)"}`,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Search & Sort */}
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "7px 12px",
              borderRadius: 12,
              background: "var(--surface)",
              border: "1px solid var(--line)",
            }}
          >
            <Search size={15} style={{ color: "var(--muted)" }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search saved…"
              aria-label="Search saved items"
              style={{
                background: "transparent",
                border: "none",
                outline: "none",
                fontSize: 13.5,
                color: "var(--ink)",
                width: 140,
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === "recent" ? "title" : "recent"))}
            className="btn btn-ghost"
            style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, padding: "7px 12px" }}
          >
            <ArrowUpDown size={14} />
            <span>{sortOrder === "recent" ? "Newest" : "Alphabetical"}</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Collections Rail + Bookmarks List */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20, alignItems: "flex-start" }}>
        {/* Collections Drawer / Bar */}
        {collections.length > 0 && (
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 18,
              padding: 16,
              display: "grid",
              gap: 6,
              gridColumn: "1 / -1",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                My Collections
              </span>
              {selectedCollectionId && (
                <button
                  type="button"
                  onClick={() => setSelectedCollectionId(null)}
                  style={{ background: "none", border: "none", padding: 0, fontSize: 12, fontWeight: 650, color: "var(--blue)", cursor: "pointer" }}
                >
                  View all collections
                </button>
              )}
            </div>

            <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
              <button
                type="button"
                onClick={() => setSelectedCollectionId(null)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "7px 14px",
                  borderRadius: 12,
                  fontSize: 13,
                  fontWeight: selectedCollectionId === null ? 650 : 550,
                  background: selectedCollectionId === null ? "var(--bg-soft)" : "transparent",
                  border: `1px solid ${selectedCollectionId === null ? "var(--line-2)" : "var(--line)"}`,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                <Folder size={14} /> All Collections
              </button>

              {collections.map((col) => {
                const isSelected = selectedCollectionId === col.id;
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setSelectedCollectionId(isSelected ? null : col.id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "7px 14px",
                      borderRadius: 12,
                      fontSize: 13,
                      fontWeight: isSelected ? 650 : 550,
                      background: isSelected ? "var(--bg-soft)" : "transparent",
                      border: `1px solid ${isSelected ? "var(--line-2)" : "var(--line)"}`,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <Folder size={14} />
                    <span>{col.title}</span>
                    <span style={{ fontSize: 11, color: "var(--muted)" }}>({col.itemCount})</span>
                    {col.isPublic ? (
                      <span title="Public collection" style={{ display: "inline-flex" }}>
                        <Eye size={12} />
                      </span>
                    ) : (
                      <span title="Private collection" style={{ display: "inline-flex" }}>
                        <Lock size={12} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Bookmarks Grid */}
        <div style={{ gridColumn: "1 / -1" }}>
          {/* Active Collection Header Banner */}
          {(() => {
            if (!selectedCollectionId) return null;
            const activeCol = collections.find((c) => c.id === selectedCollectionId);
            if (!activeCol) return null;
            const preset = coverPresetById(activeCol.coverPreset);
            return (
              <div
                style={{
                  borderRadius: 20,
                  overflow: "hidden",
                  border: "1px solid var(--line)",
                  background: "var(--surface)",
                  marginBottom: 18,
                }}
              >
                <div
                  style={{
                    height: 80,
                    background: activeCol.coverUrl ? `url(${activeCol.coverUrl}) center/cover no-repeat` : preset.gradient,
                  }}
                />
                <div
                  style={{
                    padding: "16px 20px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 14,
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <h2 className="font-display" style={{ fontSize: 19, fontWeight: 720, margin: 0 }}>
                        {activeCol.title}
                      </h2>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 650,
                          padding: "2px 8px",
                          borderRadius: 6,
                          background: activeCol.isPublic ? "rgba(5, 150, 105, 0.12)" : "var(--bg-soft)",
                          color: activeCol.isPublic ? "#059669" : "var(--muted)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        {activeCol.isPublic ? <Eye size={12} /> : <Lock size={12} />}
                        {activeCol.isPublic ? "Public" : "Private"}
                      </span>
                    </div>
                    {activeCol.description && (
                      <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--muted)", maxWidth: 600 }}>
                        {activeCol.description}
                      </p>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => void duplicateCollection(activeCol.id)}
                      disabled={dupBusy}
                      className="btn btn-ghost"
                      style={{ fontSize: 13, padding: "7px 13px", display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <Copy size={14} /> {dupBusy ? "Duplicating…" : "Duplicate"}
                    </button>
                    {activeCol.isPublic && (
                      <button
                        type="button"
                        onClick={() => void shareCollection(activeCol)}
                        className="btn btn-dark"
                        style={{ fontSize: 13, padding: "7px 14px", display: "inline-flex", alignItems: "center", gap: 6 }}
                      >
                        {shareCopied ? <Check size={14} /> : <Share2 size={14} />}
                        {shareCopied ? "Link Copied!" : "Share"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {loading && bookmarks.length === 0 ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  style={{
                    height: 140,
                    borderRadius: 18,
                    background: "var(--surface)",
                    border: "1px solid var(--line)",
                    animation: "pulse 1.5s infinite",
                  }}
                />
              ))}
            </div>
          ) : error ? (
            <div style={{ padding: "40px 20px", textAlign: "center", color: "#b3261e" }}>
              <p style={{ fontSize: 14.5, fontWeight: 650 }}>{error}</p>
              <button type="button" onClick={() => void loadBookmarks()} className="btn btn-ghost" style={{ marginTop: 10 }}>
                Try again
              </button>
            </div>
          ) : bookmarks.length === 0 ? (
            <div
              style={{
                padding: "60px 20px",
                textAlign: "center",
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: 20,
                color: "var(--muted)",
              }}
            >
              <Bookmark size={34} style={{ margin: "0 auto 12px", opacity: 0.35 }} />
              <h2 style={{ fontSize: 17, fontWeight: 680, color: "var(--ink)", margin: 0 }}>No saved items found</h2>
              <p style={{ fontSize: 14, margin: "6px auto 16px", maxWidth: 420, lineHeight: 1.55 }}>
                {query ? `No items matching “${query}”.` : "Save your favorite tools, workflows, and resources to access them instantly from anywhere."}
              </p>
              <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
                <Link href="/app#tools" className="btn btn-dark" style={{ fontSize: 13.5, padding: "10px 18px" }}>
                  Browse Tools
                </Link>
                <Link href="/app/community" className="btn btn-ghost" style={{ fontSize: 13.5, padding: "10px 18px" }}>
                  Explore Workflows
                </Link>
              </div>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
              {bookmarks.map((b) => {
                const Icon = getItemIcon(b.itemType);
                const assignedCol = collections.find((c) => c.id === b.collectionId);

                return (
                  <div
                    key={b.id}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      padding: "18px 20px",
                      borderRadius: 18,
                      background: "var(--surface)",
                      border: "1px solid var(--line)",
                      position: "relative",
                      transition: "transform 0.15s ease, box-shadow 0.15s ease",
                    }}
                  >
                    <div>
                      {/* Top badges */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              fontSize: 11,
                              fontWeight: 700,
                              textTransform: "uppercase",
                              padding: "2px 8px",
                              borderRadius: 6,
                              background: "var(--bg-soft)",
                              color: "var(--ink-2)",
                            }}
                          >
                            <Icon size={12} /> {b.itemType}
                          </span>
                          {assignedCol && (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 650,
                                padding: "2px 8px",
                                borderRadius: 6,
                                background: "rgba(36, 91, 255, 0.1)",
                                color: "var(--blue)",
                              }}
                            >
                              📁 {assignedCol.title}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => void removeBookmark(b.id)}
                          title="Remove from saved"
                          aria-label={`Remove ${b.title} from saved`}
                          style={{
                            background: "none",
                            border: "none",
                            padding: 4,
                            cursor: "pointer",
                            color: "var(--muted)",
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>

                      {/* Title & Description */}
                      <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 680, color: "var(--ink)", lineHeight: 1.35 }}>
                        {b.title}
                      </h3>
                      {b.description && (
                        <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                          {b.description}
                        </p>
                      )}

                      {b.isUnavailable && (
                        <div
                          style={{
                            marginTop: 10,
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 12,
                            color: "#b42318",
                            background: "#fef3f2",
                            padding: "6px 10px",
                            borderRadius: 8,
                          }}
                        >
                          <AlertCircle size={13} /> Original content is no longer available
                        </div>
                      )}
                    </div>

                    {/* Bottom Actions */}
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginTop: 18,
                        paddingTop: 12,
                        borderTop: "1px solid var(--line)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setAssigningBookmark(b)}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          fontSize: 12,
                          fontWeight: 650,
                          color: "var(--muted)",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                        }}
                      >
                        <Folder size={13} /> {b.collectionId ? "Change collection" : "Add to collection"}
                      </button>

                      <Link
                        href={b.url}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 13,
                          fontWeight: 680,
                          color: "var(--blue)",
                          textDecoration: "none",
                        }}
                      >
                        Open <ExternalLink size={13} />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* New Collection Modal */}
      {newCollectionOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="New Collection"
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
            if (e.target === e.currentTarget) setNewCollectionOpen(false);
          }}
        >
          <form
            onSubmit={createCollection}
            style={{
              width: "min(480px, 100%)",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 20,
              padding: "24px 26px",
              boxShadow: "0 24px 50px rgba(0,0,0,0.25)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
              <h2 className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
                Create Collection
              </h2>
              <button
                type="button"
                onClick={() => setNewCollectionOpen(false)}
                style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: "grid", gap: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                  Collection Title
                </label>
                <input
                  value={colTitle}
                  onChange={(e) => setColTitle(e.target.value)}
                  placeholder="e.g. Daily Photo Tools, Marketing Workflows"
                  required
                  maxLength={60}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: 12,
                    border: "1px solid var(--line-2)",
                    background: "var(--surface)",
                    fontSize: 14,
                    color: "var(--ink)",
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                  Description (optional)
                </label>
                <textarea
                  value={colDesc}
                  onChange={(e) => setColDesc(e.target.value)}
                  placeholder="What’s in this collection?"
                  rows={2}
                  maxLength={200}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: 12,
                    border: "1px solid var(--line-2)",
                    background: "var(--surface)",
                    fontSize: 13.5,
                    color: "var(--ink)",
                    fontFamily: "inherit",
                    resize: "vertical",
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 8 }}>
                  Cover Style
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8 }}>
                  {COVER_PRESETS.map((p) => {
                    const active = colCoverPreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setColCoverPreset(p.id)}
                        title={p.label}
                        style={{
                          height: 38,
                          borderRadius: 10,
                          background: p.gradient,
                          border: active ? "2.5px solid var(--blue)" : "1px solid rgba(255,255,255,0.2)",
                          cursor: "pointer",
                          boxShadow: active ? "0 0 0 2px var(--surface)" : "none",
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              <label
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
                <div>
                  <span style={{ display: "block", fontSize: 13.5, fontWeight: 650, color: "var(--ink)" }}>
                    Make Collection Public
                  </span>
                  <span style={{ display: "block", fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                    Public collections can be viewed by others on your creator profile.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={colPublic}
                  onChange={(e) => setColPublic(e.target.checked)}
                  style={{ accentColor: "var(--blue)", width: 16, height: 16 }}
                />
              </label>
            </div>

            {colError && (
              <p style={{ margin: "12px 0 0", fontSize: 13, color: "#b3261e", fontWeight: 600 }}>
                {colError}
              </p>
            )}

            <div style={{ marginTop: 20, display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={() => setNewCollectionOpen(false)}
                className="btn btn-ghost"
                style={{ fontSize: 13.5, padding: "9px 16px" }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={colBusy || !colTitle.trim()}
                className="btn btn-dark"
                style={{ fontSize: 13.5, padding: "9px 18px" }}
              >
                {colBusy ? "Creating…" : "Create Collection"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign to Collection Modal */}
      {assigningBookmark && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Assign to Collection"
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
            if (e.target === e.currentTarget) setAssigningBookmark(null);
          }}
        >
          <div
            style={{
              width: "min(440px, 100%)",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 20,
              padding: "24px 26px",
              boxShadow: "0 24px 50px rgba(0,0,0,0.25)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <h2 className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
                Organize in Collection
              </h2>
              <button
                type="button"
                onClick={() => setAssigningBookmark(null)}
                style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ margin: "0 0 16px", fontSize: 13.5, color: "var(--muted)" }}>
              Choose a collection for &ldquo;{assigningBookmark.title}&rdquo;:
            </p>

            <div style={{ display: "grid", gap: 8, maxHeight: 260, overflowY: "auto" }}>
              <button
                type="button"
                onClick={() => void assignToCollection(assigningBookmark.id, null)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 14px",
                  borderRadius: 12,
                  background: assigningBookmark.collectionId === null ? "var(--bg-soft)" : "var(--surface)",
                  border: "1px solid var(--line)",
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span>No Collection (Unorganized)</span>
                {assigningBookmark.collectionId === null && <span style={{ color: "var(--blue)" }}>✓</span>}
              </button>

              {collections.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void assignToCollection(assigningBookmark.id, c.id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 14px",
                    borderRadius: 12,
                    background: assigningBookmark.collectionId === c.id ? "var(--bg-soft)" : "var(--surface)",
                    border: "1px solid var(--line)",
                    fontSize: 13.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                    <Folder size={14} /> {c.title}
                  </span>
                  {assigningBookmark.collectionId === c.id && <span style={{ color: "var(--blue)" }}>✓</span>}
                </button>
              ))}
            </div>

            <div style={{ marginTop: 20, display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setAssigningBookmark(null)}
                className="btn btn-ghost"
                style={{ fontSize: 13.5, padding: "8px 16px" }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
