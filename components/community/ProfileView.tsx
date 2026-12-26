"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Ban, CalendarDays, Check, ExternalLink, Flag, Link2, Loader2, Lock,
  RefreshCw, Settings, Share2, UserCheck, UserPlus, Users,
} from "lucide-react";
import { blockUser } from "@/lib/social/client";
import {
  fetchCreatorProfile, fetchFollows, fetchPendingFollowRequests, followCreator,
  reportCommunity, respondFollow, unfollowCreator,
  type Creator, type FollowRequestItem, type ProfileResponse,
} from "@/lib/community/client";
import CreatorAvatar from "./CreatorAvatar";
import PostCard from "./PostCard";
import VerifiedBadge from "./VerifiedBadge";
import BadgeShowcase from "./BadgeShowcase";
import { coverPresetById } from "@/lib/community/covers";
import { Globe, Github, Briefcase, Twitter, Linkedin } from "lucide-react";

function CreatorRow({ creator }: { creator: Creator }) {
  const name = creator.displayName?.trim() || creator.username || "Creator";
  return (
    <Link href={`/app/community/profile/${creator.username}`} style={{ display: "flex", gap: 10, alignItems: "center", padding: "9px 0", textDecoration: "none", color: "inherit" }}>
      <CreatorAvatar displayName={creator.displayName} username={creator.username} avatarUrl={creator.avatarUrl} size={34} />
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 14, fontWeight: 680 }}>
          <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
          {creator.verifiedCreator && <VerifiedBadge size={14} />}
        </span>
        <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>@{creator.username}</span>
      </span>
    </Link>
  );
}

export default function ProfileView({ username }: { username: string }) {
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listKind, setListKind] = useState<"followers" | "following" | null>(null);
  const [list, setList] = useState<Creator[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [requests, setRequests] = useState<FollowRequestItem[] | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchCreatorProfile(username);
      setData(res);
      if (res.mine) {
        fetchPendingFollowRequests(username)
          .then((r) => setRequests(r.requests))
          .catch(() => setRequests([]));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Creator not found.");
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    void load();
  }, [load]);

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

  const toggleList = (kind: "followers" | "following") => {
    if (listKind === kind) {
      setListKind(null);
      return;
    }
    setListKind(kind);
    setList(null);
    setListError(null);
    fetchFollows(username, kind)
      .then((r) => setList(r.creators))
      .catch((e) => setListError(e instanceof Error ? e.message : "Couldn’t load this list."));
  };

  if (loading) {
    return (
      <main style={{ padding: "44px 22px", maxWidth: 860, marginInline: "auto" }}>
        <p style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--muted)", fontSize: 14 }}>
          <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> Loading profile…
        </p>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main style={{ padding: "44px 22px", maxWidth: 860, marginInline: "auto", display: "grid", gap: 12, justifyItems: "start" }}>
        <p role="alert" style={{ margin: 0, fontSize: 14.5, color: "var(--muted)" }}>{error ?? "Creator not found."}</p>
        <button type="button" className="btn btn-ghost" style={{ padding: "9px 14px", fontSize: 13 }} onClick={() => void load()}>
          <RefreshCw size={13} /> Try again
        </button>
      </main>
    );
  }

  const c = data.creator;
  const name = c.displayName?.trim() || c.username || "Creator";
  const coverPreset = coverPresetById(c.coverPreset);
  const followLabel =
    data.followStatus === "accepted" ? "Following" :
    data.followStatus === "pending" ? "Request sent" :
    c.isProfilePublic ? "Follow" : "Request to follow";

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 860, marginInline: "auto", display: "grid", gap: 16 }}>
      <section style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 18, overflow: "hidden", display: "grid", gap: 0 }}>
        {/* Profile Cover Banner */}
        <div
          style={{
            width: "100%",
            height: "clamp(120px, 18vw, 180px)",
            background: c.coverUrl ? `url("${c.coverUrl}") center/cover no-repeat` : coverPreset.gradient,
            position: "relative",
          }}
        />

        <div style={{ padding: "20px 22px", display: "grid", gap: 14 }}>
          <div style={{ display: "flex", gap: 14, alignItems: "flex-start", flexWrap: "wrap", marginTop: -42 }}>
            <CreatorAvatar displayName={c.displayName} username={c.username} avatarUrl={c.avatarUrl} frameId={c.frameId} size={72} />
            <div style={{ flex: "1 1 240px", minWidth: 0, paddingTop: 38 }}>
              <h1 className="font-display" style={{ margin: 0, fontSize: 24, fontWeight: 720, letterSpacing: "-0.02em", display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
                {name}
                {c.verifiedCreator && <VerifiedBadge size={20} />}
              </h1>
              <p style={{ margin: "2px 0 0", fontSize: 13.5, color: "var(--muted)" }}>@{c.username}</p>

              {/* Badge Showcase */}
              {c.badges && c.badges.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <BadgeShowcase badgeIds={c.badges} />
                </div>
              )}

              {c.verifiedCreator && (
                <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "#245bff", fontWeight: 650 }}>
                  Verified Creator — identity and creator trust reviewed by FileFlow.
                </p>
              )}
              <p style={{ margin: "8px 0 0", display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12.5, color: "var(--muted)" }}>
                {c.joinedAt && (
                  <span style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
                    <CalendarDays size={13} /> Joined {new Date(c.joinedAt).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })}
                  </span>
                )}
                {!c.isProfilePublic && <span style={{ display: "inline-flex", gap: 5, alignItems: "center" }}><Lock size={13} /> Private profile</span>}
                {c.creatorCategory && !data.restricted && <span>{c.creatorCategory}</span>}
              </p>
            </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {data.mine ? (
              <Link href="/app/community/settings" className="btn btn-dark" style={{ padding: "9px 15px", fontSize: 13, textDecoration: "none" }}>
                <Settings size={14} /> Edit profile
              </Link>
            ) : data.reason === "blocked" ? null : (
              <>
                {data.followStatus ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: "9px 15px", fontSize: 13 }}
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await unfollowCreator(c.id);
                        await load();
                      })
                    }
                  >
                    <UserCheck size={14} /> {followLabel}
                    <span style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500 }}>(tap to {data.followStatus === "pending" ? "cancel" : "unfollow"})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-dark"
                    style={{ padding: "9px 15px", fontSize: 13 }}
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await followCreator(c.id);
                        await load();
                      })
                    }
                  >
                    <UserPlus size={14} /> {followLabel}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "9px 13px", fontSize: 13 }}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(`${window.location.origin}/app/community/profile/${c.username}`);
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 2000);
                    } catch {
                      setNotice("Copy failed — the profile URL is in your address bar.");
                    }
                  }}
                >
                  {copied ? <Check size={14} /> : <Share2 size={14} />} {copied ? "Copied" : "Share"}
                </button>
              </>
            )}
          </div>
        </div>

        {data.reason === "blocked" ? (
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
            You can’t view this profile because of a block between your accounts.
          </p>
        ) : (
          <>
            {c.bio && <p style={{ margin: 0, fontSize: 14.5, color: "var(--ink-2)", lineHeight: 1.65 }}>{c.bio}</p>}

            {/* Social & Portfolio Links */}
            {!data.restricted && (c.websiteUrl || c.githubUrl || c.portfolioUrl || c.twitterUrl || c.linkedinUrl) && (
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
                {c.websiteUrl && (
                  <a href={c.websiteUrl} target="_blank" rel="noopener noreferrer ugc" style={{ display: "inline-flex", gap: 5, alignItems: "center", fontWeight: 650, color: "var(--blue)" }}>
                    <Globe size={13} /> Website
                  </a>
                )}
                {c.githubUrl && (
                  <a href={c.githubUrl} target="_blank" rel="noopener noreferrer ugc" style={{ display: "inline-flex", gap: 5, alignItems: "center", fontWeight: 650, color: "var(--ink)" }}>
                    <Github size={13} /> GitHub
                  </a>
                )}
                {c.portfolioUrl && (
                  <a href={c.portfolioUrl} target="_blank" rel="noopener noreferrer ugc" style={{ display: "inline-flex", gap: 5, alignItems: "center", fontWeight: 650, color: "#059669" }}>
                    <Briefcase size={13} /> Portfolio
                  </a>
                )}
                {c.twitterUrl && (
                  <a href={c.twitterUrl} target="_blank" rel="noopener noreferrer ugc" style={{ display: "inline-flex", gap: 5, alignItems: "center", fontWeight: 650, color: "#0284c7" }}>
                    <Twitter size={13} /> Twitter / X
                  </a>
                )}
                {c.linkedinUrl && (
                  <a href={c.linkedinUrl} target="_blank" rel="noopener noreferrer ugc" style={{ display: "inline-flex", gap: 5, alignItems: "center", fontWeight: 650, color: "#0077b5" }}>
                    <Linkedin size={13} /> LinkedIn
                  </a>
                )}
              </div>
            )}

            {data.restricted && data.reason === "private_profile" && (
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, display: "flex", gap: 7, alignItems: "flex-start" }}>
                <Lock size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                This profile is private. Their posts are visible to approved followers only — send a follow request above.
              </p>
            )}

            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13.5, color: "var(--muted)" }}>
              <button type="button" onClick={() => toggleList("followers")} aria-expanded={listKind === "followers"} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 13.5, color: "var(--ink-2)" }}>
                <strong style={{ color: "var(--ink)" }}>{data.followerCount ?? "—"}</strong> followers
              </button>
              <button type="button" onClick={() => toggleList("following")} aria-expanded={listKind === "following"} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 13.5, color: "var(--ink-2)" }}>
                <strong style={{ color: "var(--ink)" }}>{data.followingCount ?? "—"}</strong> following
              </button>
              <span><strong style={{ color: "var(--ink)" }}>{data.publishedCount ?? "—"}</strong> posts</span>
              <span><strong style={{ color: "var(--ink)" }}>{data.resourceCount ?? "—"}</strong> resources &amp; workflows</span>
              {data.followsYou && <span style={{ display: "inline-flex", gap: 5, alignItems: "center" }}><Users size={13} /> Follows you</span>}
            </div>

            {listKind && (
              <div style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}>
                <p style={{ margin: "0 0 6px", fontSize: 12.5, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  {listKind === "followers" ? "Followers" : "Following"}
                </p>
                {listError ? (
                  <p role="alert" style={{ margin: 0, fontSize: 13, color: "#b3261e" }}>{listError}</p>
                ) : list === null ? (
                  <p style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: "var(--muted)" }}>
                    <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> Loading…
                  </p>
                ) : list.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>Nobody here yet.</p>
                ) : (
                  list.map((p) => <CreatorRow key={p.id} creator={p} />)
                )}
              </div>
            )}

            {!data.mine && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn btn-ghost" style={{ padding: "8px 13px", fontSize: 12.5 }} onClick={() => setReportOpen((v) => !v)} aria-expanded={reportOpen}>
                  <Flag size={13} /> Report profile
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "8px 13px", fontSize: 12.5, color: confirmBlock ? "#fff" : "#b42318", background: confirmBlock ? "#b42318" : undefined }}
                  onClick={() =>
                    void (async () => {
                      if (!confirmBlock) { setConfirmBlock(true); return; }
                      setBusy(true);
                      const ok = await blockUser(c.id).catch(() => false);
                      setBusy(false);
                      if (ok) {
                        setNotice("Blocked. They can’t follow you, message you, or share files with you.");
                        await load();
                      } else {
                        setNotice("Blocking failed — please try again.");
                      }
                    })()
                  }
                >
                  <Ban size={13} /> {confirmBlock ? "Tap again to block" : "Block"}
                </button>
              </div>
            )}

            {reportOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(async () => {
                    const res = await reportCommunity({ reportedUserId: c.id, reason: reportReason, ref: `profile:${c.username}` });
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
                  placeholder="Why are you reporting this profile?"
                  aria-label="Report reason"
                  required
                  style={{ flex: "1 1 240px", padding: "10px 12px", borderRadius: 12, border: "1px solid var(--line-2)", background: "var(--surface)", fontSize: 13.5, color: "var(--ink)" }}
                />
                <button type="submit" className="btn btn-dark" style={{ padding: "10px 15px", fontSize: 13 }} disabled={busy}>Send report</button>
              </form>
            )}
          </>
        )}

        {notice && (
          <p role="status" style={{ margin: 0, fontSize: 13, color: "var(--ink-2)", background: "var(--bg-soft)", border: "1px solid var(--line)", borderRadius: 12, padding: "10px 13px", lineHeight: 1.55 }}>
            {notice}
          </p>
        )}
        </div>
      </section>

      {data.mine && requests && requests.length > 0 && (
        <section aria-label="Pending follow requests" style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 18, padding: "16px 20px", display: "grid", gap: 6 }}>
          <h2 className="font-display" style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 690 }}>Follow requests ({requests.length})</h2>
          {requests.map((r) => {
            const rn = r.creator.displayName?.trim() || r.creator.username || "Creator";
            return (
              <div key={r.followId} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", flexWrap: "wrap" }}>
                <CreatorAvatar displayName={r.creator.displayName} username={r.creator.username} avatarUrl={r.creator.avatarUrl} size={34} />
                <span style={{ flex: 1, minWidth: 140 }}>
                  <Link href={`/app/community/profile/${r.creator.username}`} style={{ fontSize: 14, fontWeight: 680, color: "var(--ink)", textDecoration: "none", display: "inline-flex", gap: 5, alignItems: "center" }}>
                    {rn} {r.creator.verifiedCreator && <VerifiedBadge size={14} />}
                  </Link>
                  <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>@{r.creator.username}</span>
                </span>
                <button type="button" className="btn btn-dark" style={{ padding: "8px 13px", fontSize: 12.5 }} disabled={busy}
                  onClick={() => void act(async () => { await respondFollow(r.followId, "accept"); await load(); })}>
                  Accept
                </button>
                <button type="button" className="btn btn-ghost" style={{ padding: "8px 13px", fontSize: 12.5 }} disabled={busy}
                  onClick={() => void act(async () => { await respondFollow(r.followId, "reject"); await load(); })}>
                  Reject
                </button>
              </div>
            );
          })}
        </section>
      )}

      {data.reason !== "blocked" && (
        <section aria-label="Posts" style={{ display: "grid", gap: 12 }}>
          <h2 className="font-display" style={{ margin: 0, fontSize: 18, fontWeight: 690 }}>
            {data.mine ? "Your posts" : "Posts"}
          </h2>
          {data.posts.length === 0 ? (
            <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>
              {data.restricted
                ? "Posts are hidden while this profile is private."
                : data.mine
                  ? "No published posts yet — share a workflow, resource, or tip from the Community feed."
                  : "No visible posts yet."}
            </p>
          ) : (
            data.posts.map((p) => <PostCard key={p.id} post={p} />)
          )}
          {data.mine && (
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--faint)", display: "flex", gap: 6, alignItems: "center" }}>
              <Link2 size={13} /> Manage drafts and visibility from each post’s page.
            </p>
          )}
        </section>
      )}
    </main>
  );
}
