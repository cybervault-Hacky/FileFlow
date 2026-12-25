"use client";
import { motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, Lock, MessageCircle, RefreshCw, UserPlus, X } from "lucide-react";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import { initialsFor } from "@/lib/supabase/profile";
import {
  fetchConversations, fetchShares, formatBytes, requestShareDownload, type ShareSummary,
} from "@/lib/social/chatClient";
import { revokeShare } from "@/lib/social/chatClient";

function DateLabel(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

function ShareRow({ share, mine, onRevoked }: { share: ShareSummary; mine: boolean; onRevoked: () => void }) {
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
    <li style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 0", flexWrap: "wrap" }}>
      <MembershipAvatar tier={other?.identityTier ?? "free"} initials={initialsFor(name)} size={36} fontSize={12} avatarId={other?.avatarId} />
      <span style={{ flex: 1, minWidth: 180 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 650 }}>
          {share.filename}
          {share.passwordProtected && active && <Lock size={12} style={{ color: "var(--muted)" }} aria-label="Password-protected" />}
        </span>
        <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)" }}>
          {mine ? `Sent to ${name}` : `From ${name}`} · {formatBytes(share.sizeBytes)} · {DateLabel(share.createdAt)} · {statusLabel}
          {canDownload && controlsLabel ? ` · ${controlsLabel}` : ""}
        </span>
        {active && needsPassword && (
          <span style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Share password"
              aria-label={`Password for ${share.filename}`}
              autoComplete="off"
              style={{ padding: "7px 11px", borderRadius: 999, border: "1px solid var(--line-2)", background: "var(--surface)", fontSize: 12.5, color: "var(--ink)", minWidth: 160 }}
            />
          </span>
        )}
        {shareError && (
          <span role="alert" style={{ display: "block", marginTop: 6, fontSize: 12, color: "#b3261e" }}>{shareError}</span>
        )}
      </span>
      {canDownload && (
        <button onClick={() => void open()} disabled={busy} style={{ display: "inline-flex", gap: 6, alignItems: "center", padding: "8px 13px", borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", fontSize: 12.5, fontWeight: 600, color: "var(--ink-2)", cursor: "pointer" }}>
          {busy ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Download size={14} />} Download
        </button>
      )}
      {mine && canDownload && (
        <button onClick={async () => { if (window.confirm("Revoke this share? The stored copy will be deleted and downloads will stop.")) { await revokeShare(share.id); onRevoked(); } }}
          style={{ display: "inline-flex", gap: 6, alignItems: "center", padding: "8px 13px", borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", fontSize: 12.5, fontWeight: 600, color: "#b42318", cursor: "pointer" }}>
          <X size={14} /> Revoke
        </button>
      )}
    </li>
  );
}

/** Chat home: accepted friends as conversations + shared-file history. */
export default function ChatHome() {
  const [conversations, setConversations] = useState<Awaited<ReturnType<typeof fetchConversations>> | null>(null);
  const [shares, setShares] = useState<{ sent: ShareSummary[]; received: ShareSummary[] } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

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
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 860, marginInline: "auto" }}>
      <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
        <h1 className="font-display" style={{ fontSize: "clamp(30px,4vw,44px)", fontWeight: 740, letterSpacing: "-0.035em", lineHeight: 1.05 }}>Chat</h1>
        <p style={{ marginTop: 10, fontSize: 14.5, color: "var(--muted)", maxWidth: 560, lineHeight: 1.6 }}>
          Private 1:1 conversations with your friends. Shared files are stored copies in private storage — revoke them any time.
        </p>
      </motion.div>

      {state === "loading" && (
        <p role="status" style={{ marginTop: 22, display: "flex", gap: 10, alignItems: "center", color: "var(--muted)", fontSize: 14.5 }}>
          <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} /> Loading conversations…
        </p>
      )}
      {state === "error" && (
        <p role="alert" style={{ marginTop: 22, fontSize: 14, color: "var(--muted)", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          We couldn’t load your conversations right now.
          <button onClick={() => void load()} className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }}><RefreshCw size={14} /> Retry</button>
        </p>
      )}

      {state === "ready" && (
        <>
          <section aria-label="Conversations" style={{ marginTop: 22, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24, padding: "clamp(20px,3vw,26px)" }}>
            <h2 className="font-display" style={{ fontSize: 17, fontWeight: 700 }}>Conversations</h2>
            {conversations?.length ? (
              <ul style={{ marginTop: 8, listStyle: "none", padding: 0 }}>
                {conversations.map((c) => {
                  const peer = c.peer;
                  const name = peer?.displayName?.trim() || peer?.username || "Friend";
                  return (
                    <li key={peer?.id ?? name} style={{ borderBottom: "1px solid var(--line-soft, var(--line))" }}>
                      <Link href={`/app/chat/${peer?.id ?? ""}`} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 2px", textDecoration: "none", color: "inherit" }}>
                        <span style={{ position: "relative", flexShrink: 0 }}>
                          <MembershipAvatar tier={peer?.identityTier ?? "free"} initials={initialsFor(name)} size={42} fontSize={14} avatarId={peer?.avatarId} />
                          {peer?.online && <span style={{ position: "absolute", right: -1, bottom: -1, width: 11, height: 11, borderRadius: 999, background: "#12b76a", border: "2px solid var(--surface)" }} />}
                        </span>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                            <span style={{ fontSize: 14.5, fontWeight: 680, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
                            {c.unread > 0 && (
                              <span style={{ marginLeft: "auto", minWidth: 20, height: 20, padding: "0 6px", borderRadius: 999, background: "var(--blue)", color: "#fff", fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{c.unread}</span>
                            )}
                          </span>
                          <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {c.lastMessage ? c.lastMessage.preview || "…" : "Start the conversation"}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p style={{ marginTop: 10, fontSize: 14, color: "var(--muted)", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <MessageCircle size={17} /> No friends yet — add one first, then your conversations will appear here.
                <Link href="/app/friends" className="btn btn-dark" style={{ padding: "9px 15px", fontSize: 13 }}><UserPlus size={14} /> Find friends</Link>
              </p>
            )}
          </section>

          <section aria-label="Shared files" style={{ marginTop: 22, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24, padding: "clamp(20px,3vw,26px)" }}>
            <h2 className="font-display" style={{ fontSize: 17, fontWeight: 700 }}>Shared files</h2>
            <p style={{ marginTop: 8, fontSize: 13, color: "var(--muted)", lineHeight: 1.55 }}>
              Shared files are private stored copies. Downloads use short-lived links; revoking deletes the stored copy.
            </p>
            {shares && (shares.sent.length || shares.received.length) ? (
              <>
                {shares.received.length > 0 && (
                  <>
                    <h3 style={{ marginTop: 16, fontSize: 14.5, fontWeight: 680 }}>Received</h3>
                    <ul style={{ listStyle: "none", padding: 0 }}>
                      {shares.received.map((s) => <ShareRow key={s.id} share={s} mine={false} onRevoked={() => void load()} />)}
                    </ul>
                  </>
                )}
                {shares.sent.length > 0 && (
                  <>
                    <h3 style={{ marginTop: 16, fontSize: 14.5, fontWeight: 680 }}>Sent</h3>
                    <ul style={{ listStyle: "none", padding: 0 }}>
                      {shares.sent.map((s) => <ShareRow key={s.id} share={s} mine={true} onRevoked={() => void load()} />)}
                    </ul>
                  </>
                )}
              </>
            ) : (
              <p style={{ marginTop: 10, fontSize: 14, color: "var(--muted)" }}>Nothing shared yet. Open a conversation and use the share button to send a private file copy.</p>
            )}
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          </section>
        </>
      )}
    </main>
  );
}
