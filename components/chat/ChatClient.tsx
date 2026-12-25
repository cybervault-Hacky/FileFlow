"use client";
import { motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ban, Check, CheckCheck, Download, FileText, Flag, Image as ImageIcon, Loader2, Lock,
  MessageCircle, RefreshCw, Send, ShieldAlert, Upload, X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import { initialsFor } from "@/lib/supabase/profile";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  blockUser, reportUser, type SocialProfile,
} from "@/lib/social/client";
import {
  fetchThread, formatBytes, formatTime, markThreadRead, requestShareDownload,
  sendMessage, uploadShare, type ChatMessage, type ThreadData,
} from "@/lib/social/chatClient";
import { parseShareControls, SHARE_EXPIRY_OPTIONS } from "@/lib/social/share-policy";

const cardStyle: React.CSSProperties = {
  marginTop: 22, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24, padding: "clamp(20px,3vw,26px)",
};

function AttachmentCard({
  messageId,
  attachment,
  isSender,
}: {
  messageId: string;
  attachment: NonNullable<ChatMessage["attachment"]>;
  isSender: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [password, setPassword] = useState("");
  const [shareError, setShareError] = useState<string | null>(null);
  const isImage = attachment.mime_type.startsWith("image/");
  const unavailable =
    attachment.status === "revoked" ||
    attachment.status === "expired" ||
    attachment.status === "uploading" ||
    // At the recipient limit the sender may still preview their own copy
    // (the server allows it and consumes nothing for the sender).
    (attachment.status === "limit_reached" && !isSender);
  const needsPassword = Boolean(attachment.password_protected && !isSender);
  const statusLabel =
    attachment.status === "revoked"
      ? "Revoked"
      : attachment.status === "expired"
        ? "Expired"
        : attachment.status === "limit_reached"
          ? isSender
            ? "Limit reached · your copy available"
            : "Download limit reached"
          : attachment.status === "uploading"
            ? "Uploading…"
            : "Private share";
  const expiresLabel = attachment.expires_at
    ? ` · expires ${new Date(attachment.expires_at).toLocaleDateString([], { day: "numeric", month: "short" })}`
    : "";
  const downloadsLabel =
    attachment.max_downloads != null
      ? ` · ${attachment.download_count ?? 0}/${attachment.max_downloads} downloads`
      : "";

  const open = async () => {
    if (needsPassword && !password) {
      setShareError("Enter the password the sender gave you for this share.");
      return;
    }
    setLoading(true);
    setShareError(null);
    const result = await requestShareDownload(attachment.id, needsPassword ? password : undefined);
    setLoading(false);
    if (result.ok) {
      setUrl(result.url);
      setPassword("");
    } else {
      setShareError(result.message);
    }
  };

  return (
    <div style={{ marginTop: 8, border: "1px solid var(--line)", borderRadius: 14, padding: 10, background: "var(--bg)", maxWidth: 300 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <span style={{ width: 36, height: 36, borderRadius: 10, background: "#eef1ff", color: "#245bff", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          {isImage ? <ImageIcon size={17} /> : <FileText size={17} />}
        </span>
        <span style={{ minWidth: 0, flex: 1 }}>
          <span style={{ display: "block", fontSize: 13, fontWeight: 650, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{attachment.filename}</span>
          <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)" }}>
            {formatBytes(attachment.size_bytes)} · {statusLabel}
            {!unavailable && expiresLabel}
            {!unavailable && downloadsLabel}
          </span>
        </span>
        {attachment.password_protected && !unavailable && (
          <Lock size={13} style={{ color: "var(--muted)", flexShrink: 0 }} aria-label="Password-protected share" />
        )}
      </div>
      {!unavailable && (
        url ? (
          <div style={{ marginTop: 10 }}>
            {isImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={attachment.filename} style={{ width: "100%", maxHeight: 260, objectFit: "cover", borderRadius: 10 }} />
            )}
            <a href={url} download={attachment.filename} target="_blank" rel="noreferrer" style={{ marginTop: 8, display: "inline-flex", gap: 6, alignItems: "center", fontSize: 12.5, fontWeight: 650, color: "var(--blue)" }}>
              <Download size={14} /> Download (link valid ~60s)
            </a>
          </div>
        ) : (
          <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
            {needsPassword && (
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Share password"
                aria-label={`Password for ${attachment.filename}`}
                autoComplete="off"
                style={{ width: "100%", padding: "8px 11px", borderRadius: 10, border: "1px solid var(--line-2)", background: "var(--surface)", fontSize: 13, color: "var(--ink)" }}
              />
            )}
            <button onClick={() => void open()} disabled={loading} style={{ display: "inline-flex", gap: 6, alignItems: "center", justifyContent: "center", padding: "8px 12px", borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", fontSize: 12.5, fontWeight: 650, color: "var(--ink-2)", cursor: "pointer" }}>
              {loading ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Download size={14} />} {isImage ? "Preview" : "Download"}
            </button>
            {shareError && (
              <p role="alert" style={{ margin: 0, fontSize: 12, color: "#b3261e", lineHeight: 1.5 }}>{shareError}</p>
            )}
          </div>
        )
      )}
      <span style={{ display: "none" }}>{messageId}</span>
    </div>
  );
}

/** 1:1 thread with realtime (Supabase messages channel) + polling fallback. */
export function ChatThread({
  peerId,
  initialSharePrompt,
  onRemoteMessage,
}: {
  peerId: string;
  initialSharePrompt?: boolean;
  onRemoteMessage?: () => void;
}) {
  const { user } = useAuth();
  const [data, setData] = useState<ThreadData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "forbidden">("loading");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showShareHelp, setShowShareHelp] = useState(initialSharePrompt ?? false);
  const [shareOptionsOpen, setShareOptionsOpen] = useState(false);
  const [shareExpiryHours, setShareExpiryHours] = useState<number>(24 * 30);
  const [shareMaxDownloads, setShareMaxDownloads] = useState<string>("");
  const [sharePassword, setSharePassword] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const next = await fetchThread(peerId);
    if (next) {
      setData(next);
      setState("ready");
    } else {
      // Distinguish forbidden (not friends/blocked) from transient errors.
      setState((prev) => (prev === "ready" ? prev : "error"));
    }
  }, [peerId]);

  useEffect(() => {
    setState("loading");
    void load();
  }, [load, peerId]);

  /* Realtime via the messages postgres_changes channel; polling every
     8s is the resilient fallback. Subscriptions clean up on unmount. */
  useEffect(() => {
    if (!data?.conversationId) return;
    const client = getSupabaseBrowserClient();
    if (!client) return;
    const channel = client
      .channel(`ff-thread-${data.conversationId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${data.conversationId}` },
        () => { void load(); onRemoteMessage?.(); }
      )
      .subscribe();
    return () => { void client.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.conversationId]);

  useEffect(() => {
    const id = window.setInterval(() => { void load(); }, 8000);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (data?.messages.length) void markThreadRead(peerId);
  }, [data?.messages.length, peerId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [data?.messages.length]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    const ok = await sendMessage(peerId, text);
    setSending(false);
    if (ok) {
      setDraft("");
      await load();
    } else {
      setNotice("Message couldn’t be sent. Check your connection and try again.");
    }
  };

  const onPickFile = async (file: File | undefined) => {
    if (!file) return;
    const controls = parseShareControls({
      expiresInHours: shareExpiryHours,
      maxDownloads: shareMaxDownloads === "" ? undefined : Number(shareMaxDownloads),
      password: sharePassword || undefined,
    });
    if (typeof controls === "string") {
      setNotice(controls);
      return;
    }
    setUploading(true);
    setNotice(null);
    const result = await uploadShare(file, peerId, {
      expiresInHours: shareExpiryHours,
      maxDownloads: controls.maxDownloads,
      password: controls.password ?? undefined,
    });
    if (!result) {
      setUploading(false);
      setNotice("Upload failed — check the file type/size or your connection, then try again.");
      return;
    }
    const ok = await sendMessage(peerId, "", result.share.id);
    setUploading(false);
    if (ok) {
      setSharePassword("");
      setShareOptionsOpen(false);
      const limitNote = controls.maxDownloads ? ` Recipient downloads: ${controls.maxDownloads}.` : "";
      const passwordNote = controls.password ? " It’s password-protected — tell your friend the password separately." : "";
      setNotice(`File shared privately with your friend.${limitNote}${passwordNote}`);
      await load();
    } else {
      setNotice("The file uploaded but the message didn’t send. Please retry sharing it.");
    }
  };

  const doBlock = async () => {
    if (!window.confirm("Block this person? They won’t be able to message or share files with you, and the friendship will be removed.")) return;
    const ok = await blockUser(peerId);
    setNotice(ok ? "User blocked." : "Couldn’t block right now — please try again.");
    if (ok) setState("forbidden");
  };

  const doReport = async () => {
    const ok = await reportUser(peerId, "Reported from chat");
    setNotice(ok ? "Thanks — this has been recorded for review." : "Couldn’t send the report right now.");
  };

  if (state === "loading") {
    return <p role="status" style={{ marginTop: 22, display: "flex", gap: 10, alignItems: "center", color: "var(--muted)", fontSize: 14.5 }}><Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} /> Loading conversation…</p>;
  }
  if (state === "forbidden") {
    return (
      <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 760, marginInline: "auto" }}>
        <div style={{ ...cardStyle, textAlign: "center" }}>
          <ShieldAlert size={30} color="var(--muted)" />
          <h1 className="font-display" style={{ fontSize: 22, fontWeight: 720, marginTop: 12 }}>This conversation isn’t available</h1>
          <p style={{ marginTop: 8, fontSize: 14, color: "var(--muted)" }}>Messaging works only between accepted friends, and this person may be blocked.</p>
          <Link href="/app/friends" className="btn btn-dark" style={{ marginTop: 16, padding: "11px 18px", fontSize: 14 }}>Go to Friends</Link>
        </div>
      </main>
    );
  }
  if (state === "error" || !data) {
    return (
      <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 760, marginInline: "auto" }}>
        <p role="alert" style={{ fontSize: 14, color: "var(--muted)", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          We couldn’t load this conversation right now.
          <button onClick={() => void load()} className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }}><RefreshCw size={14} /> Retry</button>
        </p>
      </main>
    );
  }

  const peer: SocialProfile | null = data.peer;
  const peerName = peer?.displayName?.trim() || peer?.username || "Friend";

  return (
    <main style={{ padding: "clamp(18px,3vw,36px)", maxWidth: 860, marginInline: "auto", display: "flex", flexDirection: "column", minHeight: "calc(100dvh - 40px)" }}>
      <motion.header initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <span style={{ position: "relative" }}>
          <MembershipAvatar tier={peer?.identityTier ?? "free"} initials={initialsFor(peerName)} size={46} fontSize={15} avatarId={peer?.avatarId} />
          {peer?.online && <span style={{ position: "absolute", right: -1, bottom: -1, width: 12, height: 12, borderRadius: 999, background: "#12b76a", border: "2px solid var(--surface)" }} />}
        </span>
        <span style={{ flex: 1, minWidth: 140 }}>
          <h1 className="font-display" style={{ fontSize: 21, fontWeight: 720 }}>{peerName}</h1>
          <p style={{ fontSize: 12.5, color: "var(--muted)" }}>{peer?.username ? `@${peer.username} · ` : ""}{peer?.online ? "Online now" : "Offline"}</p>
        </span>
        <span style={{ position: "relative" }}>
          <button aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} className="btn btn-ghost" style={{ padding: "9px 13px", fontSize: 13 }}>More</button>
          {menuOpen && (
            <span role="menu" style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 30, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 14, padding: 8, minWidth: 190, boxShadow: "0 18px 40px rgba(16,24,40,.14)", display: "flex", flexDirection: "column" }}>
              <button role="menuitem" onClick={() => void doReport()} style={{ textAlign: "left", padding: "9px 10px", borderRadius: 9, background: "transparent", border: 0, fontSize: 13.5, color: "var(--ink-2)", cursor: "pointer", display: "flex", gap: 8, alignItems: "center" }}><Flag size={14} /> Report user</button>
              <button role="menuitem" onClick={() => void doBlock()} style={{ textAlign: "left", padding: "9px 10px", borderRadius: 9, background: "transparent", border: 0, fontSize: 13.5, color: "#b42318", cursor: "pointer", display: "flex", gap: 8, alignItems: "center" }}><Ban size={14} /> Block user</button>
            </span>
          )}
        </span>
      </motion.header>

      {notice && <p role="status" style={{ marginTop: 14, fontSize: 13.5, fontWeight: 600, color: "var(--ink-2)", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, padding: "10px 14px" }}>{notice}</p>}
      {showShareHelp && (
        <p style={{ marginTop: 14, fontSize: 13.5, color: "var(--ink-2)", background: "#eef1ff", borderRadius: 12, padding: "11px 14px", lineHeight: 1.55 }}>
          Sharing uploads a private copy to FileFlow’s secure storage — your friend gets their own copy that you can revoke anytime. Choose a file below.
          <button aria-label="Dismiss sharing note" onClick={() => setShowShareHelp(false)} style={{ marginLeft: 8, background: "none", border: 0, cursor: "pointer", color: "var(--muted)", verticalAlign: "middle" }}><X size={14} /></button>
        </p>
      )}

      <div ref={scrollRef} aria-live="polite" style={{ flex: 1, overflowY: "auto", padding: "18px 2px", display: "flex", flexDirection: "column", gap: 6 }}>
        {!data.messages.length && (
          <div style={{ textAlign: "center", padding: "44px 16px", color: "var(--muted)" }}>
            <MessageCircle size={30} />
            <p style={{ marginTop: 10, fontSize: 14.5 }}>Say hello to {peerName}. Messages here are private to you two.</p>
          </div>
        )}
        {data.messages.map((m) => {
          const mine = m.senderId === user?.id;
          return (
            <div key={m.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "min(78%, 520px)" }}>
              <div style={{
                padding: "10px 13px", borderRadius: 16,
                borderBottomRightRadius: mine ? 5 : 16, borderBottomLeftRadius: mine ? 16 : 5,
                background: mine ? "var(--ink)" : "var(--surface)",
                color: mine ? "#fff" : "var(--ink)",
                border: mine ? "none" : "1px solid var(--line)",
                fontSize: 14.5, lineHeight: 1.5, wordBreak: "break-word",
              }}>
                {m.body}
                {m.attachment && <AttachmentCard messageId={m.id} attachment={m.attachment} isSender={mine} />}
              </div>
              <p style={{ marginTop: 4, fontSize: 11, color: "var(--faint)", display: "flex", gap: 5, alignItems: "center", justifyContent: mine ? "flex-end" : "flex-start" }}>
                {formatTime(m.createdAt)}
                {mine && (m.readAt ? <><CheckCheck size={13} /> Read</> : <><Check size={13} /> Sent</>)}
              </p>
            </div>
          );
        })}
      </div>

      {shareOptionsOpen && (
        <section aria-label="Share controls" style={{ borderTop: "1px solid var(--line)", paddingTop: 14, display: "grid", gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700 }}>Share controls</p>
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)", lineHeight: 1.55 }}>
            The file is stored privately and only {peerName} can open it. Downloads use a 60-second link.
            A password must be told to your friend separately — FileFlow never sends it in the message.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>
              Expires after
              <select
                value={shareExpiryHours}
                onChange={(e) => setShareExpiryHours(Number(e.target.value))}
                aria-label="Share expiry"
                style={{ padding: "9px 11px", borderRadius: 11, border: "1px solid var(--line-2)", background: "var(--surface)", fontSize: 13.5, color: "var(--ink)" }}
              >
                {SHARE_EXPIRY_OPTIONS.map((o) => (
                  <option key={o.hours} value={o.hours}>{o.label}</option>
                ))}
              </select>
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>
              Recipient downloads
              <select
                value={shareMaxDownloads}
                onChange={(e) => setShareMaxDownloads(e.target.value)}
                aria-label="Download limit"
                style={{ padding: "9px 11px", borderRadius: 11, border: "1px solid var(--line-2)", background: "var(--surface)", fontSize: 13.5, color: "var(--ink)" }}
              >
                <option value="">Unlimited</option>
                <option value="1">1 download</option>
                <option value="5">5 downloads</option>
                <option value="10">10 downloads</option>
                <option value="25">25 downloads</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>
              Password (optional, 6+ chars)
              <input
                type="password"
                value={sharePassword}
                onChange={(e) => setSharePassword(e.target.value)}
                aria-label="Optional share password"
                autoComplete="off"
                placeholder="Leave blank for none"
                style={{ padding: "9px 11px", borderRadius: 11, border: "1px solid var(--line-2)", background: "var(--surface)", fontSize: 13.5, color: "var(--ink)", minWidth: 190 }}
              />
            </label>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-dark" style={{ padding: "9px 15px", fontSize: 13 }} disabled={uploading} onClick={() => fileRef.current?.click()}>
              <Upload size={14} /> Choose file to share
            </button>
            <button type="button" className="btn btn-ghost" style={{ padding: "9px 15px", fontSize: 13 }} onClick={() => { setShareOptionsOpen(false); setSharePassword(""); }}>
              Close
            </button>
          </div>
        </section>
      )}

      <form onSubmit={(e) => void send(e)} style={{ display: "flex", gap: 8, alignItems: "flex-end", borderTop: "1px solid var(--line)", paddingTop: 14 }}>
        <input ref={fileRef} type="file" accept="image/*,.pdf,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx" hidden aria-hidden="true" tabIndex={-1}
          onChange={(e) => { void onPickFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" aria-label="Share a private file copy" title="Share a private file copy — set expiry, download limit and an optional password" aria-expanded={shareOptionsOpen} disabled={uploading}
          onClick={() => setShareOptionsOpen((v) => !v)}
          style={{ width: 44, height: 44, borderRadius: 12, border: "1px solid var(--line)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--ink-2)", flexShrink: 0 }}>
          {uploading ? <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} /> : <Upload size={18} />}
        </button>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
          rows={1}
          placeholder={`Message ${peerName}…`}
          aria-label={`Message ${peerName}`}
          style={{ flex: 1, minWidth: 0, padding: "12px 14px", borderRadius: 13, border: "1px solid var(--line)", background: "var(--surface)", fontSize: 14.5, color: "var(--ink)", resize: "none", maxHeight: 110 }}
        />
        <button type="submit" disabled={sending || !draft.trim()} className="btn btn-dark" style={{ height: 44, padding: "0 16px", fontSize: 14, flexShrink: 0 }}>
          {sending ? <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> : <Send size={16} />} Send
        </button>
      </form>
      <p style={{ marginTop: 8, fontSize: 11.5, color: "var(--faint)" }}>Enter to send · Shift+Enter for a new line. File sharing uploads a private stored copy (see above).</p>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </main>
  );
}
