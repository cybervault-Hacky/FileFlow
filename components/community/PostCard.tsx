"use client";
import Link from "next/link";
import { useState } from "react";
import { Bookmark, Check, Heart, Link2, Loader2, Paperclip, Workflow } from "lucide-react";
import {
  bookmarkPost, likePost, unbookmarkPost, unlikePost, type Post,
} from "@/lib/community/client";
import { POST_TYPES } from "@/lib/community/policy";
import CreatorAvatar from "./CreatorAvatar";
import VerifiedBadge from "./VerifiedBadge";

const typeLabel = (t: string) => POST_TYPES.find((x) => x.value === t)?.label ?? t;

function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

export default function PostCard({ post }: { post: Post }) {
  const [liked, setLiked] = useState(post.likedByMe);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [bookmarked, setBookmarked] = useState(post.bookmarkedByMe);
  const [bookmarkCount, setBookmarkCount] = useState(post.bookmarkCount);
  const [busy, setBusy] = useState<"like" | "bookmark" | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = post.author.displayName?.trim() || post.author.username || "Creator";
  const profileHref = post.author.username ? `/app/community/profile/${post.author.username}` : "#";

  const toggleLike = async () => {
    setBusy("like");
    setError(null);
    try {
      const res = liked ? await unlikePost(post.id) : await likePost(post.id);
      setLiked(res.liked);
      setLikeCount(res.likeCount);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t update the like.");
    } finally {
      setBusy(null);
    }
  };

  const toggleBookmark = async () => {
    setBusy("bookmark");
    setError(null);
    try {
      const res = bookmarked ? await unbookmarkPost(post.id) : await bookmarkPost(post.id);
      setBookmarked(res.bookmarked);
      setBookmarkCount(res.bookmarkCount);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t update the bookmark.");
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/app/community/post/${post.id}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed — the post link is in your address bar when opened.");
    }
  };

  const iconBtn = (active: boolean): React.CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "7px 11px",
    borderRadius: 999,
    border: "1px solid var(--line)",
    background: active ? "#eef1ff" : "var(--surface)",
    color: active ? "var(--blue)" : "var(--ink-2)",
    fontSize: 12.5,
    fontWeight: 650,
    cursor: "pointer",
  });

  return (
    <article
      style={{
        background: "var(--surface)",
        border: "1px solid var(--line)",
        borderRadius: 18,
        padding: "16px 18px",
        display: "grid",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        <Link href={profileHref} aria-label={`View ${name}’s profile`} style={{ display: "inline-flex", flexShrink: 0 }}>
          <CreatorAvatar displayName={post.author.displayName} username={post.author.username} avatarUrl={post.author.avatarUrl} frameId={post.author.frameId} size={36} />
        </Link>
        <span style={{ minWidth: 0, flex: 1 }}>
          <Link href={profileHref} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 14, fontWeight: 700, color: "var(--ink)", textDecoration: "none", maxWidth: "100%" }}>
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
            {post.author.verifiedCreator && <VerifiedBadge />}
          </Link>
          <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>
            @{post.author.username} · {timeAgo(post.publishedAt ?? post.createdAt)}
            {post.status === "draft" ? " · Draft (only you)" : ""}
          </span>
        </span>
        <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "#245bff", background: "#eef1ff", borderRadius: 999, padding: "4px 9px" }}>
          {typeLabel(post.type)}
        </span>
      </div>

      <Link href={`/app/community/post/${post.id}`} style={{ textDecoration: "none", color: "inherit", display: "grid", gap: 8 }}>
        <h3 className="font-display" style={{ margin: 0, fontSize: 17, fontWeight: 680, letterSpacing: "-0.01em", lineHeight: 1.3 }}>
          {post.title}
        </h3>
        {post.body && (
          <p style={{ margin: 0, fontSize: 14, color: "var(--ink-2)", lineHeight: 1.6, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
            {post.body}
          </p>
        )}
      </Link>

      {post.imageUrl && (
        <Link href={`/app/community/post/${post.id}`} aria-label={`Open post: ${post.title}`} style={{ display: "block" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={post.imageUrl}
            alt=""
            loading="lazy"
            style={{ width: "100%", maxHeight: 320, objectFit: "cover", borderRadius: 12, border: "1px solid var(--line)" }}
          />
        </Link>
      )}

      {(post.workflow || post.assetCount > 0 || post.category) && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {post.workflow && (
            <span style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 12, fontWeight: 650, color: "#92400e", background: "#fdf3e3", borderRadius: 999, padding: "4px 10px" }}>
              <Workflow size={13} /> Workflow · {post.workflow.stepCount} step{post.workflow.stepCount === 1 ? "" : "s"}
            </span>
          )}
          {post.category && (
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", background: "var(--bg-soft)", borderRadius: 999, padding: "4px 10px" }}>
              {post.category}
            </span>
          )}
          {post.assetCount > 0 && (
            <span style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 12, color: "var(--muted)" }}>
              <Paperclip size={13} /> {post.assetCount} attachment{post.assetCount === 1 ? "" : "s"}
            </span>
          )}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" onClick={() => void toggleLike()} disabled={busy === "like"} aria-pressed={liked} aria-label={liked ? "Unlike this post" : "Like this post"} style={iconBtn(liked)}>
          {busy === "like" ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Heart size={14} fill={liked ? "currentColor" : "none"} />}
          {likeCount > 0 ? likeCount : "Like"}
        </button>
        <button type="button" onClick={() => void toggleBookmark()} disabled={busy === "bookmark"} aria-pressed={bookmarked} aria-label={bookmarked ? "Remove bookmark" : "Bookmark this post"} style={iconBtn(bookmarked)}>
          {busy === "bookmark" ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Bookmark size={14} fill={bookmarked ? "currentColor" : "none"} />}
          {bookmarkCount > 0 ? bookmarkCount : "Save"}
        </button>
        <button type="button" onClick={() => void share()} aria-label="Copy link to this post" style={iconBtn(copied)}>
          {copied ? <Check size={14} /> : <Link2 size={14} />} {copied ? "Copied" : "Share"}
        </button>
        {error && (
          <span role="alert" style={{ fontSize: 12, color: "#b3261e" }}>{error}</span>
        )}
      </div>
    </article>
  );
}
