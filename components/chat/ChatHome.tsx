"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart2, Download, Loader2, Lock, MessageCircle, RefreshCw, X } from "lucide-react";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import { initialsFor } from "@/lib/supabase/profile";
import {
  fetchConversations, fetchShares, formatBytes, requestShareDownload, revokeShare,
  type ShareSummary,
} from "@/lib/social/chatClient";
import ConversationRail from "./ConversationRail";
import ShareAnalyticsModal from "@/components/shares/ShareAnalyticsModal";

function DateLabel(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

function ShareRow({
  share,
  mine,
  onRevoked,
  onOpenAnalytics,
}: {
  share: ShareSummary;
  mine: boolean;
  onRevoked: () => void;
  onOpenAnalytics?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [shareError, setShareError] = useState<string | null>(null);
  const other = share.other;
  const name = other?.displayName?.trim() || other?.username || "Friend";
  const active = share.status === "active";
  // Sender may still preview/download at the recipient limit (server
  // allows it, consumes nothing); recipients may not.
  const canDownload = active || (mine && share.status === "limit_reached");
  const needsPassword = Boolean(share.passwordProtected && !mine);

  // Trigger view tracking only when the recipient explicitly interacts (opens, downloads, or focuses password)
  const viewTrackedRef = useRef(false);
  const trackView = useCallback(() => {
    if (!mine && active && !viewTrackedRef.current) {
      viewTrackedRef.current = true;
      fetch(`/api/shares/${share.id}/view`, { method: "POST", credentials: "same-origin" }).catch(() => {});
    }
  }, [mine, active, share.id]);

  const statusLabel =
    share.status === "active"
      ? "Active"
      : share.status === "expired"
        ? "Expired"
        : share.status === "limit_reached"
          ? "Download limit reached"
          : share.status === "uploading"
            ? "Uploading…"
            : "Revoked";
  const controlsLabel = [
    share.expiresAt ? `expires ${DateLabel(share.expiresAt)}` : null,
    share.maxDownloads != null ? `${share.downloadCount}/${share.maxDownloads} downloads` : null,
    share.passwordProtected ? "password-protected" : null,
  ].filter(Boolean).join(" · ");

  const open = async () => {
    trackView();
    if (needsPassword && !password) {
      setShareError("Enter the password the sender gave you for this share.");
      return;
    }
    setBusy(true);
    setShareError(null);
    const result = await requestShareDownload(share.id, needsPassword ? password : undefined);
    setBusy(false);
    if (result.ok) {
      setPassword("");
      window.open(result.url, "_blank", "noopener");
    } else {
      setShareError(result.message);
    }
  };

  return (
    <li className="ffchat-share-row">
      <MembershipAvatar tier={other?.identityTier ?? "free"} initials={initialsFor(name)} size={40} fontSize={13} avatarId={other?.avatarId} avatarUrl={other?.avatarUrl} frameId={other?.frameId} />
      <span style={{ flex: 1, minWidth: 180 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 650 }}>
          {share.filename}
          {share.passwordProtected && active && <Lock size={12} style={{ color: "var(--muted)" }} aria-label="Password-protected" />}
        </span>
        <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
          {mine ? `Sent to ${name}` : `From ${name}`} · {formatBytes(share.sizeBytes)} · {DateLabel(share.createdAt)} · {statusLabel}
          {canDownload && controlsLabel ? ` · ${controlsLabel}` : ""}
        </span>
        {active && needsPassword && (
          <span style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onFocus={trackView}
              placeholder="Share password"
              aria-label={`Password for ${share.filename}`}
              autoComplete="off"
              style={{ padding: "8px 12px", borderRadius: 10, border: "1px solid var(--line-2)", background: "var(--bg)", fontSize: 12.5, color: "var(--ink)", minWidth: 170 }}
            />
          </span>
        )}
        {shareError && (
          <span role="alert" style={{ display: "block", marginTop: 6, fontSize: 12, color: "#b3261e" }}>{shareError}</span>
        )}
      </span>
      <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {canDownload && (
          <button type="button" onClick={() => void open()} disabled={busy} className="btn btn-dark" style={{ padding: "8px 14px", fontSize: 12.5 }}>
            {busy ? <Loader2 size={14} className="ffchat-spin" /> : <Download size={14} />} Download
          </button>
        )}
        {mine && onOpenAnalytics && (
          <button
            type="button"
            onClick={onOpenAnalytics}
            className="btn btn-ghost"
            style={{ padding: "8px 12px", fontSize: 12.5 }}
            title="View share analytics"
          >
            <BarChart2 size={14} /> Analytics
          </button>
        )}
        {mine && canDownload && (
          <button
            type="button"
            onClick={async () => { if (window.confirm("Revoke this share? The stored copy will be deleted and downloads will stop.")) { await revokeShare(share.id); onRevoked(); } }}
            className="btn btn-ghost"
            style={{ padding: "8px 14px", fontSize: 12.5, color: "#b42318" }}
          >
            <X size={14} /> Revoke
          </button>
        )}
      </span>
    </li>
  );
}

/** Chat home: conversation rail + shared-file library pane. */
export default function ChatHome() {
  const [conversations, setConversations] = useState<Awaited<ReturnType<typeof fetchConversations>> | null>(null);
  const [shares, setShares] = useState<{ sent: ShareSummary[]; received: ShareSummary[] } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [analyticsShareId, setAnalyticsShareId] = useState<string | null | false>(false);

  const load = useCallback(async () => {
    const [convs, sh] = await Promise.all([fetchConversations(), fetchShares()]);
    if (convs.length || sh) {
      setConversations(convs);
      setShares(sh);
      setState("ready");
    } else {
      setState("error");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <main className="ffchat-page">
      <h1 className="ffchat-sr">Chat</h1>
      <div className="ffchat-shell ffchat-shell--home">
        <ConversationRail conversations={conversations} state={state} onRetry={() => void load()} />

        <section className="ffchat-pane ffchat-homepane" aria-label="Shared files">
          {state === "loading" && (
            <div aria-hidden="true" style={{ display: "grid", gap: 18 }}>
              <div className="ffchat-card" style={{ display: "grid", gap: 12 }}>
                <div className="ffchat-skel" style={{ height: 16, width: 140 }} />
                <div className="ffchat-skel" style={{ height: 12, width: "70%" }} />
                <div className="ffchat-skel" style={{ height: 12, width: "52%" }} />
              </div>
              <div className="ffchat-card" style={{ display: "grid", gap: 12 }}>
                <div className="ffchat-skel" style={{ height: 16, width: 110 }} />
                <div className="ffchat-skel" style={{ height: 56 }} />
                <div className="ffchat-skel" style={{ height: 56 }} />
              </div>
            </div>
          )}

          {state === "error" && (
            <div className="ffchat-card ffchat-welcome" role="alert">
              <span className="ffchat-state-icon"><RefreshCw size={22} aria-hidden /></span>
              <h2 className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>We couldn’t load your chats</h2>
              <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, maxWidth: 420 }}>
                Check your connection and try again. Your conversations and shared files are stored privately — nothing is lost.
              </p>
              <button type="button" onClick={() => void load()} className="btn btn-dark" style={{ padding: "10px 17px", fontSize: 13.5 }}>
                <RefreshCw size={14} /> Retry
              </button>
            </div>
          )}

          {state === "ready" && (
            <>
              {conversations && conversations.length > 0 && (
                <div className="ffchat-card ffchat-welcome">
                  <span className="ffchat-icon-tile"><MessageCircle size={26} aria-hidden /></span>
                  <h2 className="font-display" style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.02em" }}>Pick up where you left off</h2>
                  <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, maxWidth: 420 }}>
                    Select a conversation to open it. Messages, files, and read receipts stay private between you and your friend.
                  </p>
                </div>
              )}

              <div className="ffchat-card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <h2 className="font-display" style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Shared files</h2>
                  {shares?.sent && shares.sent.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAnalyticsShareId(null)}
                      className="btn btn-ghost"
                      style={{ fontSize: 12.5, padding: "5px 12px", display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <BarChart2 size={13} /> Share Analytics
                    </button>
                  )}
                </div>
                <p style={{ marginTop: 6, fontSize: 13, color: "var(--muted)", lineHeight: 1.6 }}>
                  Shared files are private stored copies. Downloads use short-lived links; revoking deletes the stored copy.
                </p>
                {shares && (shares.sent.length || shares.received.length) ? (
                  <>
                    {shares.received.length > 0 && (
                      <>
                        <h3 style={{ marginTop: 18, fontSize: 14.5, fontWeight: 680 }}>Received</h3>
                        <ul style={{ listStyle: "none", padding: 0, marginTop: 10, display: "grid", gap: 10 }}>
                          {shares.received.map((s) => <ShareRow key={s.id} share={s} mine={false} onRevoked={() => void load()} />)}
                        </ul>
                      </>
                    )}
                    {shares.sent.length > 0 && (
                      <>
                        <h3 style={{ marginTop: 18, fontSize: 14.5, fontWeight: 680 }}>Sent</h3>
                        <ul style={{ listStyle: "none", padding: 0, marginTop: 10, display: "grid", gap: 10 }}>
                          {shares.sent.map((s) => (
                            <ShareRow
                              key={s.id}
                              share={s}
                              mine={true}
                              onRevoked={() => void load()}
                              onOpenAnalytics={() => setAnalyticsShareId(s.id)}
                            />
                          ))}
                        </ul>
                      </>
                    )}
                  </>
                ) : (
                  <p style={{ marginTop: 10, fontSize: 14, color: "var(--muted)" }}>Nothing shared yet. Open a conversation and use the share button to send a private file copy.</p>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {analyticsShareId !== false && (
        <ShareAnalyticsModal
          initialShareId={analyticsShareId}
          onClose={() => setAnalyticsShareId(false)}
        />
      )}
    </main>
  );
}
