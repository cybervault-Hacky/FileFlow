"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  fetchCreatorProfile, fetchMyPosts, updateMyProfile, type Post,
} from "@/lib/community/client";
import { COMMUNITY_CATEGORY_SUGGESTIONS } from "@/lib/community/policy";

const inputStyle = {
  width: "100%",
  padding: "11px 13px",
  borderRadius: 12,
  border: "1px solid var(--line-2)",
  background: "var(--surface)",
  fontSize: 14,
  color: "var(--ink)",
} as const;

export default function SettingsView() {
  const { user, profile } = useAuth();
  const [bio, setBio] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [category, setCategory] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [myPosts, setMyPosts] = useState<Post[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (profile?.username) {
          const res = await fetchCreatorProfile(profile.username);
          if (!alive) return;
          setBio(res.creator.bio ?? "");
          setWebsiteUrl(res.creator.websiteUrl ?? "");
          setCategory(res.creator.creatorCategory ?? "");
          setIsPublic(res.creator.isProfilePublic);
        }
        const mine = await fetchMyPosts();
        if (alive) setMyPosts(mine.posts);
      } catch {
        /* settings form still usable with empty values */
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [profile?.username]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await updateMyProfile({
        bio: bio || null,
        websiteUrl: websiteUrl || null,
        creatorCategory: category || null,
        isProfilePublic: isPublic,
      });
      setNotice("Creator profile saved.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Couldn’t save your profile.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 860, marginInline: "auto", display: "grid", gap: 18 }}>
      <header style={{ display: "grid", gap: 4 }}>
        <h1 className="font-display" style={{ margin: 0, fontSize: "clamp(28px,4vw,40px)", fontWeight: 740, letterSpacing: "-0.03em" }}>
          Community settings
        </h1>
        <p style={{ margin: 0, fontSize: 14.5, color: "var(--muted)" }}>
          Your public creator profile — free for every account, whatever your plan.
          {user && profile?.username ? (
            <> View it at{" "}
              <Link href={`/app/community/profile/${profile.username}`} style={{ color: "var(--blue)", fontWeight: 650 }}>
                /app/community/profile/{profile.username}
              </Link>
            </>
          ) : null}
        </p>
      </header>

      <form onSubmit={save} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 18, padding: "20px 22px", display: "grid", gap: 14 }}>
        <label style={{ display: "grid", gap: 6, fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>
          Bio (up to 280 characters)
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} maxLength={280} placeholder="What do you make, and who is it for?" aria-label="Creator bio" style={{ ...inputStyle, resize: "vertical" }} />
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>
          Portfolio / website URL
          <input value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://…" inputMode="url" aria-label="Portfolio or website URL" style={inputStyle} />
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>
          Creator category
          <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Design" aria-label="Creator category" list="community-settings-categories" style={inputStyle} />
          <datalist id="community-settings-categories">
            {COMMUNITY_CATEGORY_SUGGESTIONS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13.5, color: "var(--ink-2)", lineHeight: 1.55 }}>
          <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} style={{ marginTop: 3 }} />
          <span>
            <strong>Public profile.</strong> When on, anyone signed in can see your profile and public posts.
            When off, your posts are hidden from non-followers and new followers need your approval.
          </span>
        </label>
        {notice && (
          <p role="status" style={{ margin: 0, fontSize: 13, color: "var(--ink-2)", background: "var(--bg-soft)", border: "1px solid var(--line)", borderRadius: 12, padding: "10px 13px" }}>
            {notice}
          </p>
        )}
        <button type="submit" className="btn btn-dark" style={{ padding: "11px 17px", fontSize: 13.5, justifySelf: "start" }} disabled={busy || loading}>
          {busy ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={14} />}
          {loading ? "Loading…" : "Save creator profile"}
        </button>
        <p style={{ margin: 0, fontSize: 12.5, color: "var(--faint)" }}>
          Display name and avatar are managed in{" "}
          <Link href="/app/settings" style={{ color: "var(--blue)", fontWeight: 650 }}>Account settings</Link>.
        </p>
      </form>

      <section style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 18, padding: "18px 22px", display: "grid", gap: 8 }}>
        <h2 className="font-display" style={{ margin: 0, fontSize: 16, fontWeight: 690, display: "flex", gap: 8, alignItems: "center" }}>
          <ShieldCheck size={17} style={{ color: "#245bff" }} /> Verified Creator
        </h2>
        <p style={{ margin: 0, fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
          Verification is completely free. It confirms your identity and reviews your creator trust —
          follower counts, likes, and paid plans never affect the decision.
        </p>
        <Link href="/app/community/verification" className="btn btn-blue" style={{ padding: "10px 16px", fontSize: 13.5, justifySelf: "start", textDecoration: "none" }}>
          <ShieldCheck size={14} /> Open verification
        </Link>
      </section>

      <section aria-label="Your posts" style={{ display: "grid", gap: 10 }}>
        <h2 className="font-display" style={{ margin: 0, fontSize: 18, fontWeight: 690 }}>Your posts</h2>
        {myPosts.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>No posts yet — your first draft or publication starts from the Community feed’s “New post” button.</p>
        ) : (
          myPosts.map((p) => (
            <Link
              key={p.id}
              href={`/app/community/post/${p.id}`}
              style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 14, padding: "13px 16px", display: "flex", gap: 10, alignItems: "center", textDecoration: "none", color: "inherit", flexWrap: "wrap" }}
            >
              <span style={{ flex: 1, minWidth: 160, fontSize: 14, fontWeight: 650 }}>{p.title}</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: p.status === "published" ? "#0b7a52" : "var(--muted)", background: p.status === "published" ? "#e6f6ef" : "var(--bg-soft)", borderRadius: 999, padding: "3px 9px" }}>
                {p.status === "published" ? "Published" : "Draft"}
              </span>
              <span style={{ fontSize: 12, color: "var(--muted)" }}>{p.visibility}</span>
            </Link>
          ))
        )}
      </section>
    </main>
  );
}
