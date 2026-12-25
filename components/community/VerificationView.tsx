"use client";
import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Check, Clock, Info, Link2, Loader2, ShieldCheck } from "lucide-react";
import {
  addVerificationEvidence, fetchMyVerification, submitVerification,
  withdrawVerification, type VerificationState,
} from "@/lib/community/client";
import { COMMUNITY_CATEGORY_SUGGESTIONS } from "@/lib/community/policy";
import VerifiedBadge from "./VerifiedBadge";

const inputStyle = {
  width: "100%",
  padding: "11px 13px",
  borderRadius: 12,
  border: "1px solid var(--line-2)",
  background: "var(--surface)",
  fontSize: 14,
  color: "var(--ink)",
} as const;

const labelStyle = {
  display: "grid",
  gap: 6,
  fontSize: 12.5,
  fontWeight: 650,
  color: "var(--muted)",
} as const;

const STATUS_META: Record<string, { label: string; detail: string; tone: string }> = {
  pending: { label: "Submitted — awaiting review", detail: "Your application is in the queue. Nothing else is needed right now.", tone: "#92400e" },
  under_review: { label: "Under review", detail: "The Developer reviewer is looking at your application and evidence.", tone: "#245bff" },
  more_info_requested: { label: "More information requested", detail: "See what was asked below — add evidence and your application returns to review.", tone: "#92400e" },
  approved: { label: "Approved — you’re verified", detail: "Your Verified Creator badge is live on public surfaces.", tone: "#0b7a52" },
  rejected: { label: "Not approved this time", detail: "You’ll find the reason below. You may apply again after the cooldown period.", tone: "#b42318" },
  revoked: { label: "Badge revoked", detail: "Your badge was revoked; your account features are unaffected. See the reason below.", tone: "#b42318" },
  withdrawn: { label: "Withdrawn", detail: "You withdrew this application. You can apply again any time.", tone: "#667085" },
};

export default function VerificationView() {
  const [state, setState] = useState<VerificationState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forReapply, setForReapply] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  // form state
  const [displayName, setDisplayName] = useState("");
  const [category, setCategory] = useState("");
  const [reason, setReason] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [social1, setSocial1] = useState("");
  const [social2, setSocial2] = useState("");
  const [ownership, setOwnership] = useState("");
  const [extra, setExtra] = useState("");

  // evidence state
  const [evKind, setEvKind] = useState<"link" | "statement">("link");
  const [evUrl, setEvUrl] = useState("");
  const [evNote, setEvNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setState(await fetchMyVerification());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t load your verification status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await submitVerification({
        displayName,
        category: category || undefined,
        reason,
        portfolioUrl: portfolioUrl || undefined,
        websiteUrl: websiteUrl || undefined,
        socialLinks: [social1, social2].map((s) => s.trim()).filter(Boolean),
        ownershipStatement: ownership || undefined,
        extraInfo: extra || undefined,
      });
      setNotice("Application submitted. You’ll be notified of every status change.");
      setForReapply(false);
      await load();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setBusy(false);
    }
  };

  const addEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state?.latest) return;
    setBusy(true);
    setNotice(null);
    try {
      await addVerificationEvidence(state.latest.id, {
        kind: evKind,
        url: evKind === "link" ? evUrl : undefined,
        note: evNote || undefined,
      });
      setEvUrl("");
      setEvNote("");
      setNotice("Evidence added. The reviewer has been notified.");
      await load();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Couldn’t add evidence.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <main style={{ padding: "44px 22px", maxWidth: 760, marginInline: "auto" }}>
        <p style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--muted)", fontSize: 14 }}>
          <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> Loading your verification…
        </p>
      </main>
    );
  }

  const latest = state?.latest ?? null;
  const meta = latest ? STATUS_META[latest.status] : null;
  const isLive = latest && ["pending", "under_review", "more_info_requested"].includes(latest.status);
  const showForm = !latest || forReapply || (latest.status === "withdrawn");

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 760, marginInline: "auto", display: "grid", gap: 16 }}>
      <header style={{ display: "grid", gap: 4 }}>
        <h1 className="font-display" style={{ margin: 0, fontSize: "clamp(28px,4vw,40px)", fontWeight: 740, letterSpacing: "-0.03em", display: "flex", gap: 10, alignItems: "center" }}>
          Verified Creator
          {state?.badge?.status === "active" && <VerifiedBadge size={26} />}
        </h1>
        <p style={{ margin: 0, fontSize: 14.5, color: "var(--muted)", lineHeight: 1.6, maxWidth: 600 }}>
          A free badge confirming your identity and creator trust were reviewed by FileFlow.
          Followers, likes, and paid plans never influence the decision — a human reviewer makes the final call.
        </p>
      </header>

      {error && (
        <p role="alert" style={{ margin: 0, fontSize: 13.5, color: "#b3261e", background: "#fdf0ef", border: "1px solid #f3c6c0", borderRadius: 12, padding: "11px 14px" }}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" style={{ margin: 0, fontSize: 13.5, color: "var(--ink-2)", background: "var(--bg-soft)", border: "1px solid var(--line)", borderRadius: 12, padding: "11px 14px", lineHeight: 1.55 }}>
          {notice}
        </p>
      )}

      {state?.badge?.status === "active" && (
        <section style={{ background: "#eef4ff", border: "1px solid #c7d7fe", borderRadius: 16, padding: "16px 20px", display: "flex", gap: 12, alignItems: "center" }}>
          <BadgeCheck size={26} style={{ color: "#245bff", flexShrink: 0 }} />
          <span>
            <strong style={{ fontSize: 15 }}>You’re a Verified Creator.</strong>
            <span style={{ display: "block", fontSize: 13, color: "var(--ink-2)", marginTop: 2 }}>
              Approved {new Date(state.badge.approvedAt).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })} · badge shown beside your name across Community.
            </span>
          </span>
        </section>
      )}

      {latest && meta && !showForm && (
        <section style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 18, padding: "20px 22px", display: "grid", gap: 12 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13, fontWeight: 700, color: meta.tone, background: "var(--bg-soft)", border: "1px solid var(--line)", borderRadius: 999, padding: "5px 12px" }}>
              <Clock size={13} /> {meta.label}
            </span>
            <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
              Submitted {new Date(latest.createdAt).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })}
            </span>
          </div>
          <p style={{ margin: 0, fontSize: 14, color: "var(--ink-2)", lineHeight: 1.65 }}>{meta.detail}</p>

          {latest.status === "more_info_requested" && latest.requestedInfoPrompt && (
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--ink-2)", background: "#fdf8ec", border: "1px solid #ead9b8", borderRadius: 12, padding: "11px 14px", lineHeight: 1.6 }}>
              <strong>Reviewer asked:</strong> {latest.requestedInfoPrompt}
            </p>
          )}
          {latest.decisionReason && (latest.status === "rejected" || latest.status === "revoked") && (
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--ink-2)", background: "#fdf0ef", border: "1px solid #f3c6c0", borderRadius: 12, padding: "11px 14px", lineHeight: 1.6 }}>
              <strong>Reason:</strong> {latest.decisionReason}
            </p>
          )}
          {latest.status === "rejected" && latest.reapplyAfter && !state?.reapplyEligible && (
            <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
              You can apply again after {new Date(latest.reapplyAfter).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })}.
            </p>
          )}
          {latest.status === "rejected" && state?.reapplyEligible && (
            <button type="button" className="btn btn-blue" style={{ padding: "10px 16px", fontSize: 13.5, justifySelf: "start" }} onClick={() => setForReapply(true)}>
              Apply again
            </button>
          )}

          {state?.assessment && isLive && state.assessment.missingEvidence.length > 0 && (
            <div style={{ fontSize: 13, color: "var(--ink-2)", lineHeight: 1.6 }}>
              <p style={{ margin: "0 0 4px", fontWeight: 700 }}>To strengthen your application, consider adding:</p>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {state.assessment.missingEvidence.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          {state && state.evidence.length > 0 && (
            <div style={{ display: "grid", gap: 6 }}>
              <p style={{ margin: 0, fontSize: 12.5, fontWeight: 700, color: "var(--muted)" }}>Your evidence</p>
              {state.evidence.map((ev) => (
                <p key={ev.id} style={{ margin: 0, fontSize: 13, color: "var(--ink-2)", display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
                  <Link2 size={13} style={{ color: "var(--muted)" }} />
                  {ev.url ? (
                    <a href={ev.url} target="_blank" rel="noopener noreferrer ugc" style={{ color: "var(--blue)", fontWeight: 600, wordBreak: "break-all" }}>{ev.url}</a>
                  ) : (
                    <span>{ev.note}</span>
                  )}
                  {ev.note && ev.url && <span style={{ color: "var(--muted)" }}>· {ev.note}</span>}
                </p>
              ))}
            </div>
          )}

          {isLive && (
            <>
              <form onSubmit={addEvidence} style={{ borderTop: "1px solid var(--line)", paddingTop: 14, display: "grid", gap: 10 }}>
                <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700 }}>Add evidence</p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <select value={evKind} onChange={(e) => setEvKind(e.target.value as "link" | "statement")} aria-label="Evidence type" style={inputStyle}>
                    <option value="link">Link (portfolio, profile, proof)</option>
                    <option value="statement">Statement</option>
                  </select>
                </div>
                {evKind === "link" ? (
                  <input value={evUrl} onChange={(e) => setEvUrl(e.target.value)} placeholder="https://…" inputMode="url" aria-label="Evidence link" style={inputStyle} />
                ) : null}
                <input
                  value={evNote}
                  onChange={(e) => setEvNote(e.target.value)}
                  placeholder={evKind === "link" ? "Note (optional)" : "Your statement"}
                  aria-label="Evidence note"
                  style={inputStyle}
                />
                <button type="submit" className="btn btn-dark" style={{ padding: "10px 15px", fontSize: 13, justifySelf: "start" }} disabled={busy}>
                  {busy ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={14} />}
                  Add evidence
                </button>
              </form>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: "9px 14px", fontSize: 13, justifySelf: "start", color: confirmWithdraw ? "#fff" : "#b42318", background: confirmWithdraw ? "#b42318" : undefined }}
                onClick={() => {
                  if (!confirmWithdraw) { setConfirmWithdraw(true); return; }
                  setBusy(true);
                  withdrawVerification(latest.id)
                    .then(async () => { setConfirmWithdraw(false); await load(); })
                    .catch((e) => setNotice(e instanceof Error ? e.message : "Withdraw failed."))
                    .finally(() => setBusy(false));
                }}
              >
                {confirmWithdraw ? "Tap again to withdraw this application" : "Withdraw application"}
              </button>
            </>
          )}
        </section>
      )}

      {showForm && (
        <form onSubmit={submit} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 18, padding: "20px 22px", display: "grid", gap: 14 }}>
          <h2 className="font-display" style={{ margin: 0, fontSize: 18, fontWeight: 690 }}>
            {forReapply ? "Apply again" : "Request verification"}
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.6, display: "flex", gap: 7, alignItems: "flex-start" }}>
            <Info size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            We verify identity with privacy-preserving evidence — control of your website/domain, a public portfolio,
            consistent public profiles, or similar proof. We never ask for government ID by default, passwords, OTPs,
            or recovery codes. Evidence is visible only to you and the Developer reviewer.
          </p>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))" }}>
            <label style={labelStyle}>
              Creator display name
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={80} placeholder="Name you want verified" aria-label="Creator display name" style={inputStyle} />
            </label>
            <label style={labelStyle}>
              Category (optional)
              <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Design" list="verification-categories" aria-label="Creator category" style={inputStyle} />
              <datalist id="verification-categories">
                {COMMUNITY_CATEGORY_SUGGESTIONS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
          </div>
          <label style={labelStyle}>
            Why are you requesting verification?
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} required rows={3} maxLength={1000} placeholder="Who you are, what you publish, and why the badge matters for your work…" aria-label="Reason for requesting verification" style={{ ...inputStyle, resize: "vertical" }} />
          </label>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))" }}>
            <label style={labelStyle}>
              Portfolio URL (optional)
              <input value={portfolioUrl} onChange={(e) => setPortfolioUrl(e.target.value)} placeholder="https://…" inputMode="url" aria-label="Portfolio URL" style={inputStyle} />
            </label>
            <label style={labelStyle}>
              Official website (optional)
              <input value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://…" inputMode="url" aria-label="Official website URL" style={inputStyle} />
            </label>
          </div>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))" }}>
            <label style={labelStyle}>
              Public profile link 1 (optional)
              <input value={social1} onChange={(e) => setSocial1(e.target.value)} placeholder="https://…" inputMode="url" aria-label="Public profile link 1" style={inputStyle} />
            </label>
            <label style={labelStyle}>
              Public profile link 2 (optional)
              <input value={social2} onChange={(e) => setSocial2(e.target.value)} placeholder="https://…" inputMode="url" aria-label="Public profile link 2" style={inputStyle} />
            </label>
          </div>
          <label style={labelStyle}>
            Your original work (optional)
            <textarea value={ownership} onChange={(e) => setOwnership(e.target.value)} rows={3} maxLength={1500} placeholder="Explain how your published work is original and yours…" aria-label="Explanation of original work" style={{ ...inputStyle, resize: "vertical" }} />
          </label>
          <label style={labelStyle}>
            Anything else? (optional)
            <textarea value={extra} onChange={(e) => setExtra(e.target.value)} rows={2} maxLength={1500} placeholder="Supporting context for the reviewer…" aria-label="Additional supporting information" style={{ ...inputStyle, resize: "vertical" }} />
          </label>
          <button type="submit" className="btn btn-blue" style={{ padding: "12px 18px", fontSize: 14, justifySelf: "start" }} disabled={busy}>
            {busy ? <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} /> : <ShieldCheck size={15} />}
            Submit application — free
          </button>
          <p style={{ margin: 0, fontSize: 12, color: "var(--faint)", lineHeight: 1.55 }}>
            Applications may be kept while under review and for audit history afterwards; evidence is never shown publicly.
            A rejected application can be resubmitted after a 30-day cooldown.
          </p>
        </form>
      )}

      {state && state.requests.length > 1 && (
        <section style={{ display: "grid", gap: 8 }}>
          <h2 className="font-display" style={{ margin: 0, fontSize: 16, fontWeight: 690 }}>Application history</h2>
          {state.requests.map((r) => (
            <p key={r.id} style={{ margin: 0, fontSize: 13.5, color: "var(--ink-2)", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, padding: "10px 14px", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <strong>{STATUS_META[r.status]?.label ?? r.status}</strong>
              <span style={{ color: "var(--muted)" }}>
                {new Date(r.createdAt).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}
              </span>
              {r.id === latest?.id && <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--blue)" }}>CURRENT</span>}
            </p>
          ))}
        </section>
      )}
    </main>
  );
}
