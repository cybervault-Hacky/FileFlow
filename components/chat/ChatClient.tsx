"use client";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Ban, Check, CheckCheck, Download, FileText, Flag, Image as ImageIcon, Loader2, Lock,
  MessageCircle, MoreHorizontal, Paperclip, RefreshCw, Send, ShieldAlert, Upload, X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import { initialsFor } from "@/lib/supabase/profile";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  blockUser, reportUser, type SocialProfile,
} from "@/lib/social/client";
import {
  fetchConversations, fetchThread, formatBytes, formatTime, markThreadRead, requestShareDownload,
  sendMessage, uploadShare, type ChatMessage, type ConversationSummary, type ThreadData,
} from "@/lib/social/chatClient";
import { parseShareControls, SHARE_EXPIRY_OPTIONS } from "@/lib/social/share-policy";
import ConversationRail, { RailSkeleton } from "./ConversationRail";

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
    <div className="ffchat-attach" data-message-id={messageId}>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <span className="ffchat-attach-icon">
          {isImage ? <ImageIcon size={17} /> : <FileText size={17} />}
        </span>
        <span style={{ minWidth: 0, flex: 1 }}>
          <span className="ffchat-attach-name">{attachment.filename}</span>
          <span className="ffchat-attach-meta">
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
              <img src={url} alt={attachment.filename} style={{ width: "100%", maxHeight: 260, objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" }} />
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
                style={{ width: "100%", padding: "8px 11px", borderRadius: 10, border: "1px solid var(--line-2)", background: "var(--bg)", fontSize: 13, color: "var(--ink)" }}
              />
            )}
            <button type="button" onClick={() => void open()} disabled={loading} className="btn btn-dark" style={{ width: "100%", justifyContent: "center", padding: "9px 12px", fontSize: 12.5 }}>
              {loading ? <Loader2 size={14} className="ffchat-spin" /> : <Download size={14} />} {isImage ? "Preview" : "Download"}
            </button>
            {shareError && (
              <p role="alert" style={{ margin: 0, fontSize: 12, color: "#b3261e", lineHeight: 1.5 }}>{shareError}</p>
            )}
          </div>
        )
      )}
    </div>
  );
}

function sameDay(a: string, b: string): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });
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
  const reduceMotion = useReducedMotion();
  const [data, setData] = useState<ThreadData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "forbidden">("loading");
  const [convList, setConvList] = useState<ConversationSummary[] | null>(null);
  const [convState, setConvState] = useState<"loading" | "ready" | "error">("loading");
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
  const draftRef = useRef<HTMLTextAreaElement>(null);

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

  const loadConversations = useCallback(async () => {
    const list = await fetchConversations();
    if (list.length) {
      // The open thread is being read right now, so its row has no unread.
      setConvList(list.map((c) => (c.peer?.id === peerId ? { ...c, unread: 0 } : c)));
      setConvState("ready");
    } else {
      setConvState((prev) => (prev === "ready" ? prev : "error"));
    }
  }, [peerId]);

  useEffect(() => {
    setState("loading");
    void load();
    void loadConversations();
  }, [load, loadConversations, peerId]);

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

  /* Auto-grow the composer textarea (capped in CSS at 140px). */
  useEffect(() => {
    const ta = draftRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
    ta.style.overflowY = ta.scrollHeight > 140 ? "auto" : "hidden";
  }, [draft]);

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
    return (
      <main className="ffchat-page">
        <span className="ffchat-sr" role="status">Loading conversation…</span>
        <div className="ffchat-shell ffchat-shell--thread" aria-hidden="true">
          <div className="ffchat-rail">
            <div className="ffchat-rail-head">
              <div className="ffchat-skel" style={{ height: 20, width: 130 }} />
              <div className="ffchat-skel" style={{ height: 40, borderRadius: 12 }} />
            </div>
            <RailSkeleton />
          </div>
          <section className="ffchat-pane">
            <div className="ffchat-thread-head">
              <div className="ffchat-skel" style={{ width: 42, height: 42, borderRadius: 999, flexShrink: 0 }} />
              <div style={{ display: "grid", gap: 7, flex: 1 }}>
                <div className="ffchat-skel" style={{ height: 14, width: 150 }} />
                <div className="ffchat-skel" style={{ height: 11, width: 100 }} />
              </div>
            </div>
            <div className="ffchat-scroll" style={{ display: "flex", flexDirection: "column", gap: 14, paddingTop: 22 }}>
              <div className="ffchat-skel" style={{ height: 40, width: "min(52%, 280px)", borderRadius: 18 }} />
              <div className="ffchat-skel" style={{ height: 40, width: "min(38%, 210px)", borderRadius: 18, alignSelf: "flex-end" }} />
              <div className="ffchat-skel" style={{ height: 58, width: "min(60%, 320px)", borderRadius: 18 }} />
              <div className="ffchat-skel" style={{ height: 40, width: "min(44%, 240px)", borderRadius: 18, alignSelf: "flex-end" }} />
            </div>
            <div className="ffchat-composer-zone">
              <div className="ffchat-skel" style={{ height: 52, borderRadius: 24 }} />
            </div>
          </section>
        </div>
      </main>
    );
  }
  if (state === "forbidden") {
    return (
      <main className="ffchat-statepage">
        <div className="ffchat-state">
          <span className="ffchat-state-icon"><ShieldAlert size={24} aria-hidden /></span>
          <h1 className="font-display" style={{ fontSize: 21, fontWeight: 720 }}>This conversation isn’t available</h1>
          <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.6, maxWidth: 420 }}>
            Messaging works only between accepted friends, and this person may be blocked.
          </p>
          <span style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginTop: 4 }}>
            <Link href="/app/friends" className="btn btn-dark" style={{ padding: "11px 18px", fontSize: 14, textDecoration: "none" }}>Go to Friends</Link>
            <Link href="/app/chat" className="btn btn-ghost" style={{ padding: "11px 18px", fontSize: 14, textDecoration: "none" }}>All conversations</Link>
          </span>
        </div>
      </main>
    );
  }
  if (state === "error" || !data) {
    return (
      <main className="ffchat-statepage">
        <div className="ffchat-state" role="alert">
          <span className="ffchat-state-icon"><MessageCircle size={24} aria-hidden /></span>
          <h1 className="font-display" style={{ fontSize: 21, fontWeight: 720 }}>We couldn’t load this conversation</h1>
          <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.6, maxWidth: 420 }}>
            Check your connection and try again — your messages are stored privately and nothing is lost.
          </p>
          <span style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginTop: 4 }}>
            <button type="button" onClick={() => void load()} className="btn btn-dark" style={{ padding: "11px 18px", fontSize: 14 }}><RefreshCw size={14} /> Retry</button>
            <Link href="/app/chat" className="btn btn-ghost" style={{ padding: "11px 18px", fontSize: 14, textDecoration: "none" }}>All conversations</Link>
          </span>
        </div>
      </main>
    );
  }

  const peer: SocialProfile | null = data.peer;
  const peerName = peer?.displayName?.trim() || peer?.username || "Friend";
  const messages = data.messages;

  return (
    <main className="ffchat-page">
      <div className="ffchat-shell ffchat-shell--thread">
        <ConversationRail
          conversations={convList}
          state={convState}
          activePeerId={peerId}
          onRetry={() => void loadConversations()}
        />

        <section className="ffchat-pane" aria-label={`Conversation with ${peerName}`}>
          <motion.header
            className="ffchat-thread-head"
            initial={reduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            <Link className="ffchat-back ffchat-iconbtn" href="/app/chat" aria-label="Back to conversations">
              <ArrowLeft size={19} />
            </Link>
            <span style={{ position: "relative", flexShrink: 0 }}>
              <MembershipAvatar tier={peer?.identityTier ?? "free"} initials={initialsFor(peerName)} size={44} fontSize={14} avatarId={peer?.avatarId} avatarUrl={peer?.avatarUrl} frameId={peer?.frameId} />
              {peer?.online && <span className="ffchat-dot" aria-hidden="true" />}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <h1 className="font-display" style={{ fontSize: 18, fontWeight: 720, letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{peerName}</h1>
              <p style={{ fontSize: 12.5, color: "var(--muted)" }}>
                {peer?.username ? `@${peer.username} · ` : ""}{peer?.customStatus ? `“${peer.customStatus}” · ` : ""}{peer?.presenceStatus ?? (peer?.online ? "Online now" : "Offline")}
              </p>
            </span>
            <span
              style={{ position: "relative", flexShrink: 0 }}
              onKeyDown={(e) => { if (e.key === "Escape") setMenuOpen(false); }}
            >
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Conversation options"
                onClick={() => setMenuOpen((v) => !v)}
                className="ffchat-iconbtn"
              >
                <MoreHorizontal size={20} />
              </button>
              {menuOpen && (
                <>
                  <button type="button" aria-hidden="true" tabIndex={-1} className="ffchat-menu-backdrop" onClick={() => setMenuOpen(false)} />
                  <span role="menu" className="ffchat-menu ffchat-rise">
                    <button
                      type="button"
                      role="menuitem"
                      className="ffchat-menu-item"
                      onClick={() => { setMenuOpen(false); void doReport(); }}
                    >
                      <Flag size={14} /> Report user
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="ffchat-menu-item ffchat-menu-item--danger"
                      onClick={() => { setMenuOpen(false); void doBlock(); }}
                    >
                      <Ban size={14} /> Block user
                    </button>
                  </span>
                </>
              )}
            </span>
          </motion.header>

          {(notice || showShareHelp) && (
            <div className="ffchat-bannerzone">
              {notice && (
                <p role="status" className="ffchat-banner ffchat-banner--notice">{notice}</p>
              )}
              {showShareHelp && (
                <p className="ffchat-banner ffchat-banner--help">
                  Sharing uploads a private copy to FileFlow’s secure storage — your friend gets their own copy that you can revoke anytime. Choose a file below.
                  <button type="button" aria-label="Dismiss sharing note" onClick={() => setShowShareHelp(false)} style={{ marginLeft: 8, background: "none", border: 0, cursor: "pointer", color: "var(--muted)", verticalAlign: "middle" }}><X size={14} /></button>
                </p>
              )}
            </div>
          )}

          <div ref={scrollRef} className="ffchat-scroll" aria-live="polite" aria-label="Messages">
            {!messages.length && (
              <div className="ffchat-empty">
                <span className="ffchat-icon-tile" style={{ marginBottom: 0 }}><MessageCircle size={26} aria-hidden /></span>
                <p style={{ fontSize: 14.5, lineHeight: 1.6 }}>Say hello to {peerName}. Messages here are private to you two.</p>
              </div>
            )}
            {messages.map((m, i) => {
              const mine = m.senderId === user?.id;
              const prev = messages[i - 1];
              const next = messages[i + 1];
              const dayChanged = !prev || !sameDay(prev.createdAt, m.createdAt);
              const groupedWithPrev = Boolean(
                prev && prev.senderId === m.senderId && !dayChanged &&
                (+new Date(m.createdAt) - +new Date(prev.createdAt)) < 5 * 60_000
              );
              const isGroupEnd = !(
                next && next.senderId === m.senderId && sameDay(m.createdAt, next.createdAt) &&
                (+new Date(next.createdAt) - +new Date(m.createdAt)) < 5 * 60_000
              );
              return (
                <Fragment key={m.id}>
                  {dayChanged && (
                    <div className="ffchat-day"><span>{dayLabel(m.createdAt)}</span></div>
                  )}
                  <motion.div
                    className={`ffchat-msg ${mine ? "ffchat-msg--mine" : "ffchat-msg--theirs"}`}
                    style={{ marginTop: groupedWithPrev ? 3 : 14 }}
                    initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, ease: "easeOut" }}
                  >
                    {!mine && (
                      <span style={{ width: 28, flexShrink: 0 }} aria-hidden={isGroupEnd ? undefined : "true"}>
                        {isGroupEnd && (
                          <MembershipAvatar tier={peer?.identityTier ?? "free"} initials={initialsFor(peerName)} size={28} fontSize={10} avatarId={peer?.avatarId} avatarUrl={peer?.avatarUrl} frameId={peer?.frameId} />
                        )}
                      </span>
                    )}
                    <div className="ffchat-msg-main">
                      <div className={`ffchat-bubble ${mine ? "ffchat-bubble--mine" : "ffchat-bubble--theirs"}${isGroupEnd ? (mine ? " ffchat-bubble--tail-mine" : " ffchat-bubble--tail-theirs") : ""}`}>
                        {m.body}
                        {m.attachment && <AttachmentCard messageId={m.id} attachment={m.attachment} isSender={mine} />}
                      </div>
                      {isGroupEnd && (
                        <p className="ffchat-meta" style={{ justifyContent: mine ? "flex-end" : "flex-start" }}>
                          {formatTime(m.createdAt)}
                          {mine && (m.readAt ? <><CheckCheck size={13} aria-hidden /> Read</> : <><Check size={13} aria-hidden /> Sent</>)}
                        </p>
                      )}
                    </div>
                  </motion.div>
                </Fragment>
              );
            })}
          </div>

          <div className="ffchat-composer-zone">
            {shareOptionsOpen && (
              <section aria-label="Share controls" className="ffchat-sharepanel ffchat-rise">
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

            {uploading && (
              <p className="ffchat-uploading" role="status">
                <Loader2 size={14} className="ffchat-spin" aria-hidden /> Uploading privately…
              </p>
            )}

            <form onSubmit={(e) => void send(e)} className="ffchat-composer">
              <input ref={fileRef} type="file" accept="image/*,.pdf,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx" hidden aria-hidden="true" tabIndex={-1}
                onChange={(e) => { void onPickFile(e.target.files?.[0]); e.target.value = ""; }} />
              <button type="button" aria-label="Share a private file copy" title="Share a private file copy — set expiry, download limit and an optional password" aria-expanded={shareOptionsOpen} disabled={uploading}
                onClick={() => setShareOptionsOpen((v) => !v)}
                className="ffchat-iconbtn">
                {uploading ? <Loader2 size={18} className="ffchat-spin" aria-hidden /> : <Paperclip size={18} aria-hidden />}
              </button>
              <textarea
                ref={draftRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
                rows={1}
                placeholder={`Message ${peerName}…`}
                aria-label={`Message ${peerName}`}
                className="ffchat-input"
              />
              <button type="submit" aria-label="Send message" disabled={sending || !draft.trim()} className="ffchat-send">
                {sending ? <Loader2 size={16} className="ffchat-spin" aria-hidden /> : <Send size={16} aria-hidden />}
              </button>
            </form>
            <p className="ffchat-hint">Enter to send · Shift+Enter for a new line. File sharing uploads a private stored copy (see above).</p>
          </div>
        </section>
      </div>
    </main>
  );
}
