"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  BadgeCheck, Check, Clock, Loader2, RefreshCw, Search, ShieldAlert, ShieldCheck, X,
} from "lucide-react";
import VerifiedBadge from "@/components/community/VerifiedBadge";

interface Counts {
  pending: number;
  under_review: number;
  more_info_requested: number;
  approved: number;
  rejected: number;
  revoked: number;
  withdrawn: number;
  badgesActive: number;
  badgesRevoked: number;
}

interface ListItem {
  id: string;
  displayName: string;
  category: string | null;
  status: string;
  createdAt: string;
  recommendation: string | null;
  applicant: {
    id: string;
    username: string | null;
    displayName: string | null;
    verifiedCreator: boolean;
  } | null;
}

interface Signal {
  key: string;
  label: string;
  status: "positive" | "neutral" | "concern";
  detail: string;
}

interface Detail {
  request: Record<string, unknown>;
  evidence: Array<Record<string, unknown>>;
  assessments: Array<Record<string, unknown>>;
  applicant: { username: string | null; displayName: string | null; verifiedCreator: boolean; joinedAt: string | null } | null;
  badge: Record<string, unknown> | null;
}

const REC_META: Record<string, { label: string; color: string }> = {
  recommend_approval: { label: "Analysis recommends approval", color: "#0b7a52" },
  recommend_rejection: { label: "Analysis recommends rejection", color: "#b42318" },
  request_more_info: { label: "Analysis: request more info", color: "#92400e" },
  manual_review: { label: "Analysis: manual review required", color: "#667085" },
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  under_review: "Under review",
  more_info_requested: "More info requested",
  approved: "Approved",
  rejected: "Rejected",
  revoked: "Revoked",
  withdrawn: "Withdrawn",
};

async function devReq<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: "same-origin", ...init });
  const data = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
  if (res.status === 403) {
    const err = new Error("forbidden");
    (err as { status?: number }).status = 403;
    throw err;
  }
  if (!res.ok) throw new Error(data?.message || `Request failed (${res.status}).`);
  return data as T;
}

const inputStyle = {
  padding: "10px 12px",
  borderRadius: 12,
  border: "1px solid var(--line-2)",
  background: "var(--surface)",
  fontSize: 14,
  color: "var(--ink)",
} as const;

export default function VerificationCenter() {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [items, setItems] = useState<ListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("live");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [decisionReason, setDecisionReason] = useState("");
  const [requestedInfo, setRequestedInfo] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [confirmAction, setConfirmAction] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ status: statusFilter });
      if (q.trim()) params.set("q", q.trim());
      const res = await devReq<{ counts: Counts; requests: ListItem[] }>(
        `/api/developer/verification?${params.toString()}`
      );
      setCounts(res.counts);
      setItems(res.requests);
      setForbidden(false);
    } catch (e) {
      if ((e as { status?: number }).status === 403) setForbidden(true);
      else setError(e instanceof Error ? e.message : "Couldn’t load the verification inbox.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, q]);

  const loadDetail = useCallback(async (id: string) => {
    try {
      const res = await devReq<Detail>(`/api/developer/verification/${id}`);
      setDetail(res);
    } catch {
      setDetail(null);
    }
  }, []);

  useEffect(() => {
    void loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const decide = async (action: "approve" | "reject" | "request-info" | "revoke") => {
    if (!selectedId) return;
    if (confirmAction !== action) {
      setConfirmAction(action);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await devReq(`/api/developer/verification/${selectedId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          reason: decisionReason || undefined,
          requestedInfo: requestedInfo || undefined,
          internalNote: internalNote || undefined,
        }),
      });
      setNotice(`Decision recorded: ${action}.`);
      setConfirmAction(null);
      setDecisionReason("");
      setRequestedInfo("");
      setInternalNote("");
      await loadList();
      await loadDetail(selectedId);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Decision failed.");
    } finally {
      setBusy(false);
    }
  };

  if (forbidden) {
    return (
      <main style={{ padding: "44px 22px", maxWidth: 760, marginInline: "auto", display: "grid", gap: 10, justifyItems: "start" }}>
        <h1 className="font-display" style={{ margin: 0, fontSize: 26, fontWeight: 720 }}>Verified Creators</h1>
        <p role="alert" style={{ margin: 0, fontSize: 14.5, color: "var(--muted)", lineHeight: 1.65 }}>
          Developer access only. This inbox is authorized server-side on every request — there is no client-side bypass.
        </p>
        <Link href="/app/developer" style={{ fontSize: 13.5, fontWeight: 650, color: "var(--blue)" }}>Back to Control Center</Link>
      </main>
    );
  }

  const filters: Array<[string, string]> = [
    ["live", "Live queue"],
    ["pending", "Pending"],
    ["under_review", "Under review"],
    ["more_info_requested", "More info"],
    ["approved", "Approved"],
    ["rejected", "Rejected"],
    ["revoked", "Revoked"],
    ["withdrawn", "Withdrawn"],
    ["all", "All"],
  ];

  const latestAssessment = detail?.assessments?.[0] as Record<string, unknown> | undefined;
  const badgeActive = detail?.badge?.status === "active";
  const reqStatus = detail ? String(detail.request.status) : "";
  const isLive = ["pending", "under_review", "more_info_requested"].includes(reqStatus);

  return (
    <main style={{ padding: "clamp(22px,3.5vw,40px)", maxWidth: 1180, marginInline: "auto", display: "grid", gap: 16 }}>
      <header style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <span style={{ flex: 1, minWidth: 240 }}>
          <h1 className="font-display" style={{ margin: 0, fontSize: "clamp(26px,3.6vw,38px)", fontWeight: 740, letterSpacing: "-0.03em", display: "flex", gap: 10, alignItems: "center" }}>
            <ShieldCheck size={28} style={{ color: "#245bff" }} /> Verified Creators
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 14, color: "var(--muted)", lineHeight: 1.6, maxWidth: 620 }}>
            Review applications, read the deterministic trust analysis, and make the final human decision.
            Automation advises — it never grants or rejects. Every decision is audited.
          </p>
        </span>
        <Link href="/app/developer" style={{ fontSize: 13.5, fontWeight: 650, color: "var(--blue)" }}>← Control Center</Link>
      </header>

      {counts && (
        <section aria-label="Verification counts" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {[
            ["Pending", counts.pending],
            ["Under review", counts.under_review],
            ["More info requested", counts.more_info_requested],
            ["Approved", counts.approved],
            ["Rejected", counts.rejected],
            ["Active badges", counts.badgesActive],
            ["Revoked badges", counts.badgesRevoked],
          ].map(([label, value]) => (
            <span key={label as string} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 14, padding: "10px 15px", fontSize: 13, color: "var(--muted)" }}>
              <strong style={{ color: "var(--ink)", fontSize: 16 }}>{value}</strong> {label as string}
            </span>
          ))}
        </section>
      )}

      {notice && (
        <p role="status" style={{ margin: 0, fontSize: 13.5, color: "var(--ink-2)", background: "var(--bg-soft)", border: "1px solid var(--line)", borderRadius: 12, padding: "11px 14px" }}>
          {notice}
        </p>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {filters.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setStatusFilter(value)}
            aria-pressed={statusFilter === value}
            style={{
              padding: "8px 13px", borderRadius: 999, border: "1px solid var(--line)", fontSize: 12.5, fontWeight: 650, cursor: "pointer",
              background: statusFilter === value ? "var(--ink)" : "var(--surface)",
              color: statusFilter === value ? "#fff" : "var(--ink-2)",
            }}
          >
            {label}
          </button>
        ))}
        <form onSubmit={(e) => { e.preventDefault(); void loadList(); }} style={{ display: "flex", gap: 8, marginLeft: "auto" }} role="search">
          <label style={{ display: "flex", gap: 8, alignItems: "center", ...inputStyle }}>
            <Search size={15} style={{ color: "var(--muted)" }} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or username…" aria-label="Search applications" style={{ border: "none", outline: "none", background: "transparent", fontSize: 13.5, color: "var(--ink)" }} />
          </label>
          <button type="submit" className="btn btn-dark" style={{ padding: "10px 15px", fontSize: 13 }}>Search</button>
        </form>
        <button type="button" className="btn btn-ghost" style={{ padding: "10px 14px", fontSize: 13 }} onClick={() => void loadList()}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))", alignItems: "start" }}>
        <section aria-label="Applications" style={{ display: "grid", gap: 10 }}>
          {loading ? (
            <p style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--muted)", fontSize: 14 }}>
              <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} /> Loading applications…
            </p>
          ) : error ? (
            <p role="alert" style={{ margin: 0, fontSize: 13.5, color: "#b3261e" }}>{error}</p>
          ) : items.length === 0 ? (
            <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>No applications match this filter.</p>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => { setSelectedId(item.id); setConfirmAction(null); }}
                aria-pressed={selectedId === item.id}
                style={{
                  textAlign: "left", background: "var(--surface)", border: selectedId === item.id ? "1px solid var(--blue)" : "1px solid var(--line)",
                  borderRadius: 14, padding: "13px 16px", cursor: "pointer", display: "grid", gap: 4, color: "inherit",
                }}
              >
                <span style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 14.5 }}>{item.displayName}</strong>
                  {item.applicant?.verifiedCreator && <VerifiedBadge size={15} />}
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--muted)", background: "var(--bg-soft)", borderRadius: 999, padding: "3px 9px" }}>
                    {STATUS_LABEL[item.status] ?? item.status}
                  </span>
                </span>
                <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                  @{item.applicant?.username ?? "—"}{item.category ? ` · ${item.category}` : ""} · {new Date(item.createdAt).toLocaleDateString()}
                </span>
                {item.recommendation && REC_META[item.recommendation] && (
                  <span style={{ fontSize: 12, fontWeight: 650, color: REC_META[item.recommendation].color }}>
                    {REC_META[item.recommendation].label}
                  </span>
                )}
              </button>
            ))
          )}
        </section>

        <section aria-label="Application detail" style={{ display: "grid", gap: 12 }}>
          {!detail ? (
            <p style={{ margin: 0, fontSize: 14, color: "var(--muted)", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 16, padding: "20px" }}>
              Select an application to review its evidence and trust analysis.
            </p>
          ) : (
            <>
              <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 16, padding: "18px 20px", display: "grid", gap: 12 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <h2 className="font-display" style={{ margin: 0, fontSize: 19, fontWeight: 700, flex: 1 }}>
                    {String(detail.request.displayName)}
                  </h2>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--muted)", background: "var(--bg-soft)", borderRadius: 999, padding: "4px 10px" }}>
                    {STATUS_LABEL[reqStatus] ?? reqStatus}
                  </span>
                  {badgeActive && (
                    <span style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 11.5, fontWeight: 700, color: "#0b7a52", background: "#e6f6ef", borderRadius: 999, padding: "4px 10px" }}>
                      <BadgeCheck size={13} /> Badge active
                    </span>
                  )}
                </div>
                <dl style={{ margin: 0, display: "grid", gap: 8, fontSize: 13.5 }}>
                  <div><dt style={{ fontWeight: 700, color: "var(--muted)", fontSize: 12 }}>Applicant</dt><dd style={{ margin: "2px 0 0" }}>@{detail.applicant?.username ?? "—"} ({String(detail.request.displayName)})</dd></div>
                  <div><dt style={{ fontWeight: 700, color: "var(--muted)", fontSize: 12 }}>Why verification</dt><dd style={{ margin: "2px 0 0", whiteSpace: "pre-wrap" }}>{String(detail.request.reason)}</dd></div>
                  {detail.request.portfolioUrl ? (
                    <div><dt style={{ fontWeight: 700, color: "var(--muted)", fontSize: 12 }}>Portfolio</dt><dd style={{ margin: "2px 0 0" }}><a href={String(detail.request.portfolioUrl)} target="_blank" rel="noopener noreferrer ugc" style={{ color: "var(--blue)", fontWeight: 600, wordBreak: "break-all" }}>{String(detail.request.portfolioUrl)}</a></dd></div>
                  ) : null}
                  {detail.request.websiteUrl ? (
                    <div><dt style={{ fontWeight: 700, color: "var(--muted)", fontSize: 12 }}>Official website</dt><dd style={{ margin: "2px 0 0" }}><a href={String(detail.request.websiteUrl)} target="_blank" rel="noopener noreferrer ugc" style={{ color: "var(--blue)", fontWeight: 600, wordBreak: "break-all" }}>{String(detail.request.websiteUrl)}</a></dd></div>
                  ) : null}
                  {Array.isArray(detail.request.socialLinks) && (detail.request.socialLinks as string[]).length > 0 ? (
                    <div><dt style={{ fontWeight: 700, color: "var(--muted)", fontSize: 12 }}>Public profiles</dt><dd style={{ margin: "2px 0 0", display: "grid", gap: 2 }}>{(detail.request.socialLinks as string[]).map((l) => (<a key={l} href={l} target="_blank" rel="noopener noreferrer ugc" style={{ color: "var(--blue)", fontWeight: 600, wordBreak: "break-all" }}>{l}</a>))}</dd></div>
                  ) : null}
                  {detail.request.ownershipStatement ? (
                    <div><dt style={{ fontWeight: 700, color: "var(--muted)", fontSize: 12 }}>Ownership statement</dt><dd style={{ margin: "2px 0 0", whiteSpace: "pre-wrap" }}>{String(detail.request.ownershipStatement)}</dd></div>
                  ) : null}
                  {detail.request.extraInfo ? (
                    <div><dt style={{ fontWeight: 700, color: "var(--muted)", fontSize: 12 }}>Additional information</dt><dd style={{ margin: "2px 0 0", whiteSpace: "pre-wrap" }}>{String(detail.request.extraInfo)}</dd></div>
                  ) : null}
                  {detail.request.decisionReason ? (
                    <div><dt style={{ fontWeight: 700, color: "var(--muted)", fontSize: 12 }}>Decision reason (applicant-visible)</dt><dd style={{ margin: "2px 0 0" }}>{String(detail.request.decisionReason)}</dd></div>
                  ) : null}
                  {detail.request.internalNote ? (
                    <div><dt style={{ fontWeight: 700, color: "var(--muted)", fontSize: 12 }}>Internal note (never shown to applicant)</dt><dd style={{ margin: "2px 0 0" }}>{String(detail.request.internalNote)}</dd></div>
                  ) : null}
                </dl>

                {detail.evidence.length > 0 && (
                  <div>
                    <p style={{ margin: "0 0 6px", fontSize: 12.5, fontWeight: 700, color: "var(--muted)" }}>Evidence</p>
                    {detail.evidence.map((ev, i) => (
                      <p key={i} style={{ margin: "0 0 4px", fontSize: 13 }}>
                        {ev.url ? (
                          <a href={String(ev.url)} target="_blank" rel="noopener noreferrer ugc" style={{ color: "var(--blue)", fontWeight: 600, wordBreak: "break-all" }}>{String(ev.url)}</a>
                        ) : (
                          <span>{String(ev.note ?? "")}</span>
                        )}
                        {ev.note && ev.url ? <span style={{ color: "var(--muted)" }}> · {String(ev.note)}</span> : null}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {latestAssessment && (
                <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 16, padding: "18px 20px", display: "grid", gap: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 720, display: "flex", gap: 8, alignItems: "center" }}>
                    <ShieldAlert size={16} style={{ color: "#245bff" }} /> Trust analysis (advisory)
                  </h3>
                  {REC_META[String(latestAssessment.recommendation)] && (
                    <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: REC_META[String(latestAssessment.recommendation)].color }}>
                      {REC_META[String(latestAssessment.recommendation)].label}
                    </p>
                  )}
                  <p style={{ margin: 0, fontSize: 13.5, color: "var(--ink-2)", lineHeight: 1.65 }}>{String(latestAssessment.explanation)}</p>
                  <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 6 }}>
                    {((latestAssessment.signals as Signal[]) ?? []).map((sg) => (
                      <li key={sg.key} style={{ display: "flex", gap: 8, fontSize: 13, alignItems: "flex-start" }}>
                        <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, marginTop: 5, flexShrink: 0, background: sg.status === "positive" ? "#0b7a52" : sg.status === "concern" ? "#b42318" : "#98a2b3" }} />
                        <span><strong>{sg.label}:</strong> <span style={{ color: "var(--ink-2)" }}>{sg.detail}</span></span>
                      </li>
                    ))}
                  </ul>
                  {Array.isArray(latestAssessment.concerns) && (latestAssessment.concerns as string[]).length > 0 && (
                    <div>
                      <p style={{ margin: "0 0 4px", fontSize: 12.5, fontWeight: 700, color: "#b42318" }}>Concerns</p>
                      {(latestAssessment.concerns as string[]).map((c) => (
                        <p key={c} style={{ margin: "0 0 3px", fontSize: 13, color: "var(--ink-2)" }}>• {c}</p>
                      ))}
                    </div>
                  )}
                  {Array.isArray(latestAssessment.missing_evidence) && (latestAssessment.missing_evidence as string[]).length > 0 && (
                    <div>
                      <p style={{ margin: "0 0 4px", fontSize: 12.5, fontWeight: 700, color: "#92400e" }}>Missing evidence</p>
                      {(latestAssessment.missing_evidence as string[]).map((c) => (
                        <p key={c} style={{ margin: "0 0 3px", fontSize: 13, color: "var(--ink-2)" }}>• {c}</p>
                      ))}
                    </div>
                  )}
                  <p style={{ margin: 0, fontSize: 11.5, color: "var(--faint)" }}>
                    Deterministic rules over real account data — no AI, no score. Follower count, account age, and membership never decide.
                  </p>
                </div>
              )}

              <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 16, padding: "18px 20px", display: "grid", gap: 10 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 720 }}>Developer decision</h3>
                <label style={{ display: "grid", gap: 5, fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>
                  Reason (required to reject or revoke; visible to applicant)
                  <textarea value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} rows={2} maxLength={1000} aria-label="Decision reason" placeholder="Why this decision…" style={{ ...inputStyle, resize: "vertical" }} />
                </label>
                <label style={{ display: "grid", gap: 5, fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>
                  Information requested (for “request more info”)
                  <textarea value={requestedInfo} onChange={(e) => setRequestedInfo(e.target.value)} rows={2} maxLength={1000} aria-label="Information requested" placeholder="Exactly what evidence would satisfy this…" style={{ ...inputStyle, resize: "vertical" }} />
                </label>
                <label style={{ display: "grid", gap: 5, fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>
                  Internal note (never shown to applicant)
                  <textarea value={internalNote} onChange={(e) => setInternalNote(e.target.value)} rows={2} maxLength={2000} aria-label="Internal note" style={{ ...inputStyle, resize: "vertical" }} />
                </label>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-blue" style={{ padding: "10px 16px", fontSize: 13.5 }} disabled={busy || !isLive} onClick={() => void decide("approve")}>
                    {busy && confirmAction === "approve" ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={14} />}
                    {confirmAction === "approve" ? "Tap again to approve + grant badge" : "Approve"}
                  </button>
                  <button type="button" className="btn btn-dark" style={{ padding: "10px 16px", fontSize: 13.5 }} disabled={busy || !isLive} onClick={() => void decide("request-info")}>
                    <Clock size={14} />
                    {confirmAction === "request-info" ? "Tap again to send request" : "Request more info"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: "10px 16px", fontSize: 13.5, color: confirmAction === "reject" ? "#fff" : "#b42318", background: confirmAction === "reject" ? "#b42318" : undefined }}
                    disabled={busy || !isLive}
                    onClick={() => void decide("reject")}
                  >
                    <X size={14} /> {confirmAction === "reject" ? "Tap again to reject" : "Reject"}
                  </button>
                  {badgeActive && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: "10px 16px", fontSize: 13.5, color: confirmAction === "revoke" ? "#fff" : "#b42318", background: confirmAction === "revoke" ? "#b42318" : undefined }}
                      disabled={busy}
                      onClick={() => void decide("revoke")}
                    >
                      <ShieldAlert size={14} /> {confirmAction === "revoke" ? "Tap again to revoke badge" : "Revoke badge"}
                    </button>
                  )}
                </div>
                {!isLive && !badgeActive && (
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)" }}>This application is {STATUS_LABEL[reqStatus] ?? reqStatus} — no further live decision is available.</p>
                )}
                <p style={{ margin: 0, fontSize: 11.5, color: "var(--faint)" }}>
                  Approvals create the badge server-side, write an audit event, and notify the creator. Revoke keeps the original approval + revocation records.
                </p>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
