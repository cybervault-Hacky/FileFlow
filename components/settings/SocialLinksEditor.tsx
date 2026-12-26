"use client";

import { useState, type FormEvent } from "react";
import { Globe, Github, Briefcase, Twitter, Linkedin, Check, AlertCircle, Loader2, Lock, Eye } from "lucide-react";
import { authInputStyle } from "@/components/auth/AuthShell";

interface SocialLinksEditorProps {
  initialBio?: string | null;
  initialWebsiteUrl?: string | null;
  initialGithubUrl?: string | null;
  initialPortfolioUrl?: string | null;
  initialTwitterUrl?: string | null;
  initialLinkedinUrl?: string | null;
  initialIsPublic?: boolean;
  onSaved?: () => void;
}

export default function SocialLinksEditor({
  initialBio = "",
  initialWebsiteUrl = "",
  initialGithubUrl = "",
  initialPortfolioUrl = "",
  initialTwitterUrl = "",
  initialLinkedinUrl = "",
  initialIsPublic = true,
  onSaved,
}: SocialLinksEditorProps) {
  const [bio, setBio] = useState(initialBio || "");
  const [websiteUrl, setWebsiteUrl] = useState(initialWebsiteUrl || "");
  const [githubUrl, setGithubUrl] = useState(initialGithubUrl || "");
  const [portfolioUrl, setPortfolioUrl] = useState(initialPortfolioUrl || "");
  const [twitterUrl, setTwitterUrl] = useState(initialTwitterUrl || "");
  const [linkedinUrl, setLinkedinUrl] = useState(initialLinkedinUrl || "");
  const [isPublic, setIsPublic] = useState(initialIsPublic);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setErr(null);

    try {
      const res = await fetch("/api/community/profile", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bio: bio.trim() || null,
          websiteUrl: websiteUrl.trim() || null,
          githubUrl: githubUrl.trim() || null,
          portfolioUrl: portfolioUrl.trim() || null,
          twitterUrl: twitterUrl.trim() || null,
          linkedinUrl: linkedinUrl.trim() || null,
          isProfilePublic: isPublic,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.code) {
        throw new Error(data.message || "Failed to update profile information.");
      }

      setMsg("Bio, social links, and visibility updated.");
      onSaved?.();
      setTimeout(() => setMsg(null), 4000);
    } catch (e: any) {
      setErr(e.message || "Could not save profile details.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ marginTop: 28, scrollMarginTop: 90, display: "grid", gap: 16 }}>
      <div>
        <h3 style={{ fontSize: 14.5, fontWeight: 700, margin: 0 }}>Biography & Social Links</h3>
        <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
          Displayed on your public Creator Profile. Links must begin with http:// or https://.
        </span>
      </div>

      {/* Bio Input */}
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
          <label htmlFor="prof-bio" style={{ fontSize: 13, fontWeight: 650 }}>
            Bio
          </label>
          <span style={{ fontSize: 11.5, color: bio.length > 280 ? "#dc2626" : "var(--muted)" }}>
            {bio.length} / 280
          </span>
        </div>
        <textarea
          id="prof-bio"
          rows={3}
          value={bio}
          onChange={(e) => setBio(e.target.value.slice(0, 280))}
          placeholder="Tell other creators about your tools, projects, and creative workflows…"
          maxLength={280}
          style={{
            ...authInputStyle,
            width: "100%",
            resize: "vertical",
            minHeight: 74,
            padding: "10px 12px",
            lineHeight: 1.5,
          }}
        />
      </div>

      {/* Social Links Grid */}
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        <div>
          <label htmlFor="prof-website" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 650, marginBottom: 6 }}>
            <Globe size={13} style={{ color: "var(--blue)" }} /> Website
          </label>
          <input
            id="prof-website"
            type="url"
            placeholder="https://yourwebsite.com"
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
            maxLength={300}
            style={authInputStyle}
          />
        </div>

        <div>
          <label htmlFor="prof-github" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 650, marginBottom: 6 }}>
            <Github size={13} /> GitHub
          </label>
          <input
            id="prof-github"
            type="url"
            placeholder="https://github.com/username"
            value={githubUrl}
            onChange={(e) => setGithubUrl(e.target.value)}
            maxLength={300}
            style={authInputStyle}
          />
        </div>

        <div>
          <label htmlFor="prof-portfolio" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 650, marginBottom: 6 }}>
            <Briefcase size={13} style={{ color: "#059669" }} /> Portfolio
          </label>
          <input
            id="prof-portfolio"
            type="url"
            placeholder="https://dribbble.com or bento.me"
            value={portfolioUrl}
            onChange={(e) => setPortfolioUrl(e.target.value)}
            maxLength={300}
            style={authInputStyle}
          />
        </div>

        <div>
          <label htmlFor="prof-twitter" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 650, marginBottom: 6 }}>
            <Twitter size={13} style={{ color: "#0284c7" }} /> Twitter / X
          </label>
          <input
            id="prof-twitter"
            type="url"
            placeholder="https://x.com/username"
            value={twitterUrl}
            onChange={(e) => setTwitterUrl(e.target.value)}
            maxLength={300}
            style={authInputStyle}
          />
        </div>

        <div>
          <label htmlFor="prof-linkedin" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 650, marginBottom: 6 }}>
            <Linkedin size={13} style={{ color: "#0077b5" }} /> LinkedIn
          </label>
          <input
            id="prof-linkedin"
            type="url"
            placeholder="https://linkedin.com/in/username"
            value={linkedinUrl}
            onChange={(e) => setLinkedinUrl(e.target.value)}
            maxLength={300}
            style={authInputStyle}
          />
        </div>
      </div>

      {/* Visibility Toggle */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderRadius: 14, border: "1px solid var(--line, #e2e8f0)", background: "var(--surface-subtle, #f8fafc)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {isPublic ? <Eye size={18} style={{ color: "#059669" }} /> : <Lock size={18} style={{ color: "var(--muted)" }} />}
          <div>
            <span style={{ fontSize: 13, fontWeight: 700 }}>Public Creator Profile</span>
            <p style={{ fontSize: 12, color: "var(--muted)", margin: "1px 0 0" }}>
              {isPublic ? "Your profile, bio, and public posts can be viewed by other community members." : "Your profile is private. Only accepted followers can view your bio and posts."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsPublic(!isPublic)}
          style={{
            padding: "6px 12px",
            borderRadius: 8,
            border: "1px solid var(--line)",
            background: isPublic ? "#ecfdf5" : "var(--surface)",
            color: isPublic ? "#065f46" : "var(--muted)",
            fontSize: 12,
            fontWeight: 650,
            cursor: "pointer",
          }}
        >
          {isPublic ? "Public" : "Private"}
        </button>
      </div>

      {/* Action buttons */}
      <div>
        <button
          type="submit"
          disabled={saving}
          className="btn btn-dark"
          style={{ padding: "10px 20px", fontSize: 13.5, fontWeight: 650, display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          {saving ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={14} />}
          {saving ? "Saving Details…" : "Save Bio & Social Links"}
        </button>
      </div>

      {msg && <p role="status" style={{ fontSize: 13, color: "#065f46", fontWeight: 600 }}>{msg}</p>}
      {err && <p role="alert" style={{ fontSize: 13, color: "#b3261e", fontWeight: 600 }}>{err}</p>}
    </form>
  );
}
