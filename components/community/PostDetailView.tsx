"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft, Bookmark, Check, Download, Eye, Flag, Heart, Link2, Loader2,
  Lock, Pencil, RefreshCw, Trash2, Users, Workflow, Globe,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useMembership } from "@/components/membership/useMembership";
import {
  addCollectionItem, bookmarkPost, createPost, deletePost, fetchAssetDownloadUrl,
  fetchCollections, fetchPost, likePost, reportCommunity, unbookmarkPost,
  unlikePost, type Collection, type Post, type PostAsset,
} from "@/lib/community/client";
import { POST_TYPES } from "@/lib/community/policy";
import {
  loadWorkflows, saveWorkflowsList, stepLabel, validateSavedWorkflow,
  workflowLimitsForTier, type WorkflowStep,
} from "@/lib/workflows/workflow";
import Composer from "./Composer";
import CreatorAvatar from "./CreatorAvatar";
import VerifiedBadge from "./VerifiedBadge";

const typeLabel = (t: string) => POST_TYPES.find((x) => x.value === t)?.label ?? t;

function VisibilityNote({ visibility }: { visibility: string }) {
  if (visibility === "followers") {
    return <span style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 12, color: "var(--muted)" }}><Users size={13} /> Visible to the author’s followers</span>;
  }
  if (visibility === "private") {
    return <span style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 12, color: "var(--muted)" }}><Lock size={13} /> Only you can see this post</span>;
  }
  return <span style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 12, color: "var(--muted)" }}><Globe size={13} /> Public</span>;
}

export default function PostDetailView({ id }: { id: string }) {
  const { user } = useAuth();
  const membership = useMembership();
  const ownerKey = user?.id ?? "guest";
  const [post, setPost] = useState<Post | null>(null);
  const [assets, setAssets] = useState<PostAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [bookmarked, setBookmarked] = useState(false);
  const [bookmarkCount, setBookmarkCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [collections, setCollections] = useState<Collection[]>([]);
  const [pickedCollection, setPickedCollection] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchPost(id);
      setPost(res.post);
      setAssets(res.assets);
      setLiked(res.post.likedByMe);
      setLikeCount(res.post.likeCount);
      setBookmarked(res.post.bookmarkedByMe);
      setBookmarkCount(res.post.bookmarkCount);
    } catch (e) {
      setError(e instanceof Error ? e.message : "This post isn’t available.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (post?.mine) {
      fetchCollections().then((r) => setCollections(r.collections)).catch(() => undefined);
    }
  }, [post?.mine]);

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

  const importWorkflow = () => {
    if (!post?.workflow?.steps) return;
    const validated = validateSavedWorkflow(
      { name: post.workflow.name, steps: post.workflow.steps, packageZip: false },
      membership.tier
    );
    if (typeof validated === "string") {
      setNotice(validated);
      return;
    }
    const limits = workflowLimitsForTier(membership.tier);
    const existing = loadWorkflows(ownerKey);
    if (existing.length >= limits.maxSaved) {
      setNotice(
        membership.tier === "free"
          ? `Free accounts can save up to ${limits.maxSaved} workflows. Delete one in the Workflow Builder, then import again.`
          : "Your saved workflow library is full."
      );
      return;
    }
    saveWorkflowsList(ownerKey, [validated, ...existing]);
    setNotice(`Imported “${validated.name}” into your Workflow Builder.`);
  };

  if (loading) {
    return (
      <main style={{ padding: "44px 22px", maxWidth: 860, marginInline: "auto" }}>
        <p style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--muted)", fontSize: 14 }}>
          <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> Loading post…
        </p>
      </main>
    );
  }

  if (error || !post) {
    return (
      <main style={{ padding: "44px 22px", maxWidth: 860, marginInline: "auto", display: "grid", gap: 12, justifyItems: "start" }}>
        <Link href="/app/community" style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13.5, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
          <ArrowLeft size={15} /> Back to Community
        </Link>
        <p role="alert" style={{ margin: 0, fontSize: 14.5, color: "var(--muted)" }}>
          {error ?? "This post isn’t available — it may be private, in drafts, or removed."}
        </p>
        <button type="button" className="btn btn-ghost" style={{ padding: "9px 14px", fontSize: 13 }} onClick={() => void load()}>
          <RefreshCw size={13} /> Try again
        </button>
      </main>
    );
  }

  const name = post.author.displayName?.trim() || post.author.username || "Creator";
  const profileHref = post.author.username ? `/app/community/profile/${post.author.username}` : "#";
  const steps = (post.workflow?.steps ?? []) as WorkflowStep[];
  const iconBtn = (active: boolean): React.CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "8px 13px",
    borderRadius: 999,
    border: "1px solid var(--line)",
    background: active ? "#eef1ff" : "var(--surface)",
    color: active ? "var(--blue)" : "var(--ink-2)",
    fontSize: 13,
    fontWeight: 650,
    cursor: "pointer",
  });

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 860, marginInline: "auto", display: "grid", gap: 16 }}>
      <Link href="/app/community" style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13.5, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
        <ArrowLeft size={15} /> Community
      </Link>

      {editing ? (
        <Composer
          initial={post}
          onCancel={() => setEditing(false)}
          onDone={async (updated) => {
            setEditing(false);
            setPost(updated);
            await load();
          }}
        />
      ) : (
        <>
          <article style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 18, padding: "20px 22px", display: "grid", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <Link href={profileHref} aria-label={`View ${name}’s profile`} style={{ display: "inline-flex" }}>
                <CreatorAvatar displayName={post.author.displayName} username={post.author.username} avatarUrl={post.author.avatarUrl} frameId={post.author.frameId} size={42} />
              </Link>
              <span style={{ minWidth: 0, flex: 1 }}>
                <Link href={profileHref} style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 15, fontWeight: 700, color: "var(--ink)", textDecoration: "none" }}>
                  {name}
                  {post.author.verifiedCreator && <VerifiedBadge size={17} />}
                </Link>
                <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>
                  @{post.author.username}
                  {post.publishedAt ? ` · ${new Date(post.publishedAt).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })}` : " · Draft"}
                </span>
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "#245bff", background: "#eef1ff", borderRadius: 999, padding: "4px 9px" }}>
                {typeLabel(post.type)}
              </span>
            </div>

            <h1 className="font-display" style={{ margin: 0, fontSize: "clamp(22px,3vw,30px)", fontWeight: 720, letterSpacing: "-0.02em", lineHeight: 1.25 }}>
              {post.title}
            </h1>

            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <VisibilityNote visibility={post.visibility} />
              {post.category && <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", background: "var(--bg-soft)", borderRadius: 999, padding: "4px 10px" }}>{post.category}</span>}
              {post.externalUrl && (
                <a href={post.externalUrl} target="_blank" rel="noopener noreferrer ugc" style={{ fontSize: 12.5, fontWeight: 650, color: "var(--blue)", display: "inline-flex", gap: 5, alignItems: "center" }}>
                  <Link2 size={13} /> External resource
                </a>
              )}
            </div>

            {post.body && (
              <p style={{ margin: 0, fontSize: 15, color: "var(--ink-2)", lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{post.body}</p>
            )}

            {assets.filter((a) => a.kind === "image" && a.url).map((a) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={a.id} src={a.url as string} alt={a.filename} style={{ width: "100%", maxHeight: 440, objectFit: "cover", borderRadius: 14, border: "1px solid var(--line)" }} />
            ))}

            {assets.filter((a) => a.kind === "file").length > 0 && (
              <div style={{ display: "grid", gap: 8 }}>
                <p style={{ margin: 0, fontSize: 12.5, fontWeight: 700, color: "var(--muted)" }}>Attached files</p>
                {assets.filter((a) => a.kind === "file").map((a) => (
                  <div key={a.id} style={{ display: "flex", gap: 10, alignItems: "center", border: "1px solid var(--line)", borderRadius: 12, padding: "10px 13px" }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.filename}</span>
                    <span style={{ fontSize: 12, color: "var(--muted)" }}>{Math.max(1, Math.round(a.sizeBytes / 1024))} KB</span>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: "7px 12px", fontSize: 12.5 }}
                      onClick={() =>
                        void act(async () => {
                          const dl = await fetchAssetDownloadUrl(a.id);
                          window.open(dl.url, "_blank", "noopener");
                        })
                      }
                    >
                      <Download size={13} /> Download
                    </button>
                  </div>
                ))}
              </div>
            )}

            {post.workflow && steps.length > 0 && (
              <section aria-label="Workflow steps" style={{ border: "1px solid #ead9b8", background: "#fdf8ec", borderRadius: 14, padding: "14px 16px", display: "grid", gap: 10 }}>
                <p style={{ margin: 0, display: "flex", gap: 7, alignItems: "center", fontSize: 13.5, fontWeight: 700, color: "#92400e" }}>
                  <Workflow size={15} /> {post.workflow.name} — {steps.length} step{steps.length === 1 ? "" : "s"}
                </p>
                <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 4, fontSize: 13.5, color: "var(--ink-2)" }}>
                  {steps.map((s, i) => (
                    <li key={i}>{stepLabel(s)}</li>
                  ))}
                </ol>
                <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.55 }}>
                  Configuration only — no files are included. Importing saves it to your Workflow Builder; running it uses your own files and your usual credit rules.
                </p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <button type="button" className="btn btn-dark" style={{ padding: "9px 15px", fontSize: 13 }} disabled={busy} onClick={importWorkflow}>
                    <Download size={13} /> Import to my Workflow Builder
                  </button>
                  <Link href="/app/tools/workflow-builder" style={{ fontSize: 13, fontWeight: 650, color: "var(--blue)" }}>
                    Open Workflow Builder
                  </Link>
                </div>
              </section>
            )}

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", borderTop: "1px solid var(--line)", paddingTop: 14 }}>
              <button
                type="button"
                aria-pressed={liked}
                style={iconBtn(liked)}
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const res = liked ? await unlikePost(post.id) : await likePost(post.id);
                    setLiked(res.liked);
                    setLikeCount(res.likeCount);
                  })
                }
              >
                <Heart size={14} fill={liked ? "currentColor" : "none"} /> {likeCount > 0 ? likeCount : "Like"}
              </button>
              <button
                type="button"
                aria-pressed={bookmarked}
                style={iconBtn(bookmarked)}
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const res = bookmarked ? await unbookmarkPost(post.id) : await bookmarkPost(post.id);
                    setBookmarked(res.bookmarked);
                    setBookmarkCount(res.bookmarkCount);
                  })
                }
              >
                <Bookmark size={14} fill={bookmarked ? "currentColor" : "none"} /> {bookmarkCount > 0 ? bookmarkCount : "Save"}
              </button>
              {!post.mine && (
                <button type="button" style={iconBtn(reportOpen)} onClick={() => setReportOpen((v) => !v)} aria-expanded={reportOpen}>
                  <Flag size={14} /> Report
                </button>
              )}
              {post.mine && (
                <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8 }}>
                  <button type="button" className="btn btn-ghost" style={{ padding: "8px 13px", fontSize: 13 }} onClick={() => setEditing(true)}>
                    <Pencil size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: "8px 13px", fontSize: 13, color: confirmDelete ? "#fff" : "#b42318", background: confirmDelete ? "#b42318" : undefined }}
                    onClick={() => {
                      if (!confirmDelete) { setConfirmDelete(true); return; }
                      void act(async () => {
                        await deletePost(post.id);
                        window.location.href = "/app/community";
                      });
                    }}
                  >
                    <Trash2 size={13} /> {confirmDelete ? "Tap again to delete" : "Delete"}
                  </button>
                </span>
              )}
            </div>

            {reportOpen && !post.mine && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(async () => {
                    const res = await reportCommunity({ reportedUserId: post.author.id, reason: reportReason, ref: `post:${post.id}` });
                    setReportOpen(false);
                    setReportReason("");
                    setNotice(res.message ?? "Thanks — the Developer team will review this report.");
                  });
                }}
                style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
              >
                <input
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Why are you reporting this post?"
                  aria-label="Report reason"
                  required
                  style={{ flex: "1 1 240px", padding: "10px 12px", borderRadius: 12, border: "1px solid var(--line-2)", background: "var(--surface)", fontSize: 13.5, color: "var(--ink)" }}
                />
                <button type="submit" className="btn btn-dark" style={{ padding: "10px 15px", fontSize: 13 }} disabled={busy}>
                  Send report
                </button>
              </form>
            )}

            {post.mine && collections.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <label style={{ fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }} htmlFor="add-to-collection">Add to collection</label>
                <select id="add-to-collection" value={pickedCollection} onChange={(e) => setPickedCollection(e.target.value)} style={{ padding: "9px 11px", borderRadius: 11, border: "1px solid var(--line-2)", background: "var(--surface)", fontSize: 13.5, color: "var(--ink)" }}>
                  <option value="">Choose…</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "9px 13px", fontSize: 13 }}
                  disabled={!pickedCollection || busy}
                  onClick={() =>
                    void act(async () => {
                      await addCollectionItem(pickedCollection, post.id);
                      setNotice("Added to your collection.");
                    })
                  }
                >
                  <Check size={13} /> Add
                </button>
              </div>
            )}

            {notice && (
              <p role="status" style={{ margin: 0, fontSize: 13, color: "var(--ink-2)", background: "var(--bg-soft)", border: "1px solid var(--line)", borderRadius: 12, padding: "10px 13px", lineHeight: 1.55 }}>
                {notice}
              </p>
            )}

            {post.mine && (
              <p style={{ margin: 0, fontSize: 12, color: "var(--faint)", display: "inline-flex", gap: 5, alignItems: "center" }}>
                <Eye size={13} /> This is your post — only people allowed by its visibility can see it.
              </p>
            )}
          </article>
        </>
      )}
    </main>
  );
}
