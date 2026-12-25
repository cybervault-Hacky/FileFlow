"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Gift, Loader2, RefreshCw, Share2, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { fetchMyReferral, type ReferralMe } from "@/lib/credits/client";

/**
 * Compact Invite Friends entry point for the dashboard header. Opens a
 * modal with the signed-in user's referral code/link, copy + native
 * share actions (clipboard fallback), and genuine progress counts from
 * /api/referrals/me. Reward rules are unchanged and server-enforced:
 * the inviter earns 40 bonus credits only after the invited friend
 * verifies their email AND completes a first successful operation
 * (see lib/credits/referral.ts). No fake rewards are shown.
 */

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

type LoadState = "idle" | "loading" | "ready" | "error";

export default function InviteFriends() {
  const { user, configured } = useAuth();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<ReferralMe | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("idle");
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const copiedTimer = useRef<number | null>(null);

  const load = useCallback(async () => {
    setLoadState("loading");
    const next = await fetchMyReferral();
    if (next) {
      setData(next);
      setLoadState("ready");
    } else {
      setLoadState("error");
    }
  }, []);

  useEffect(() => {
    if (open && loadState === "idle") void load();
  }, [open, loadState, load]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(
    () => () => {
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    },
    []
  );

  const close = useCallback(() => {
    setOpen(false);
    setCopied(false);
    setShareNote(null);
    triggerRef.current?.focus();
  }, []);

  if (!configured || !user) return null;

  const link =
    data && typeof window !== "undefined" ? `${window.location.origin}${data.signupPath}` : "";

  const markCopied = () => {
    setCopied(true);
    setShareNote("Invite link copied — paste it anywhere to share.");
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(false), 2400);
  };

  const handleCopy = async () => {
    if (!link) return;
    if (await copyText(link)) markCopied();
    else setShareNote("Could not copy automatically — long-press the link above to copy it.");
  };

  const handleShare = async () => {
    if (!link) return;
    const nav = navigator as Navigator & {
      share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
    };
    if (typeof nav.share === "function") {
      try {
        await nav.share({
          title: "Join me on FileFlow",
          text: "Convert, compress and organize your files — effortlessly. Create your free account with my invite link:",
          url: link,
        });
        return;
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return; // user dismissed the sheet
        /* fall through to copy fallback */
      }
    }
    if (await copyText(link)) {
      markCopied();
      setShareNote("Native sharing isn't available here — your invite link was copied instead.");
    } else {
      setShareNote("Could not copy automatically — long-press the link above to copy it.");
    }
  };

  const stats: [string, number][] = data
    ? [
        ["Invited", data.invitedCount],
        ["Completed", data.completedCount],
        ["Waiting for email verification", data.waitingVerificationCount],
        ["Waiting for first operation", data.waitingOperationCount],
      ]
    : [];

  return (
    <>
      <motion.button
        ref={triggerRef}
        type="button"
        aria-label="Invite friends"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Invite friends — earn 40 bonus credits per completed referral"
        onClick={() => setOpen(true)}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        transition={{ type: "spring", stiffness: 500, damping: 28 }}
        style={{
          width: 44,
          height: 44,
          borderRadius: 999,
          border: "1px solid var(--line)",
          background: "rgba(36,91,255,.08)",
          color: "var(--blue)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          cursor: "pointer",
        }}
      >
        <Gift size={19} />
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) close();
            }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 90,
              background: "rgba(17,19,24,.45)",
              backdropFilter: "blur(3px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="invite-friends-title"
              initial={{ opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ type: "spring", stiffness: 380, damping: 32 }}
              style={{
                width: "min(460px, 100%)",
                maxHeight: "calc(100dvh - 40px)",
                overflowY: "auto",
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: 24,
                boxShadow: "0 40px 80px -24px rgba(17,19,24,.45)",
                padding: "24px 24px 20px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 14,
                    background: "rgba(36,91,255,.10)",
                    color: "var(--blue)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Gift size={20} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h2
                    id="invite-friends-title"
                    className="font-display"
                    style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.02em" }}
                  >
                    Invite Friends
                  </h2>
                  <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 1 }}>
                    Earn 40 bonus credits for each friend who completes signup
                  </p>
                </div>
                <button
                  ref={closeRef}
                  type="button"
                  aria-label="Close invite panel"
                  onClick={close}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 999,
                    border: "1px solid var(--line)",
                    background: "var(--surface)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--ink-2)",
                    flexShrink: 0,
                    cursor: "pointer",
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              <p style={{ fontSize: 14, lineHeight: 1.65, color: "var(--ink-2)", marginTop: 16 }}>
                Share your personal link. When a friend signs up with it, verifies their email, and
                completes their first successful operation, you receive{" "}
                <strong style={{ fontWeight: 700 }}>40 bonus credits</strong> — yours never expire.
                Invited friends don’t receive credits for joining.
              </p>

              {loadState === "loading" && (
                <p
                  role="status"
                  style={{ marginTop: 20, display: "flex", alignItems: "center", gap: 10, color: "var(--muted)", fontSize: 14 }}
                >
                  <Loader2 size={17} style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} />
                  <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                  Loading your referral link…
                </p>
              )}

              {loadState === "error" && (
                <p
                  role="alert"
                  style={{ marginTop: 20, fontSize: 13.5, color: "var(--muted)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}
                >
                  We couldn’t load your referral link right now.
                  <button onClick={() => void load()} className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }}>
                    <RefreshCw size={14} /> Retry
                  </button>
                </p>
              )}

              {loadState === "ready" && data && (
                <>
                  <div style={{ marginTop: 20 }}>
                    <p style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", fontWeight: 700, color: "var(--faint)" }}>
                      Your invite code
                    </p>
                    <p
                      className="font-display"
                      style={{
                        marginTop: 7,
                        display: "inline-block",
                        fontSize: 17,
                        fontWeight: 750,
                        letterSpacing: "0.06em",
                        padding: "9px 16px",
                        borderRadius: 12,
                        border: "1px dashed var(--line-2)",
                        background: "var(--bg-soft)",
                        color: "var(--ink)",
                      }}
                    >
                      {data.code}
                    </p>
                  </div>

                  <div style={{ marginTop: 16 }}>
                    <p style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", fontWeight: 700, color: "var(--faint)" }}>
                      Your personal link
                    </p>
                    <div style={{ marginTop: 7, display: "flex", gap: 9, alignItems: "stretch" }}>
                      <code
                        style={{
                          flex: 1,
                          minWidth: 0,
                          display: "flex",
                          alignItems: "center",
                          fontSize: 12.5,
                          padding: "10px 13px",
                          borderRadius: 12,
                          border: "1px solid var(--line)",
                          background: "var(--bg-soft)",
                          color: "var(--ink-2)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {link}
                      </code>
                      <button onClick={() => void handleCopy()} className="btn btn-dark" style={{ padding: "10px 16px", fontSize: 13.5, flexShrink: 0 }}>
                        {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy link"}
                      </button>
                    </div>
                    <button
                      onClick={() => void handleShare()}
                      className="btn btn-ghost"
                      style={{ marginTop: 9, width: "100%", padding: "10px 16px", fontSize: 13.5 }}
                    >
                      <Share2 size={15} /> Share invitation
                    </button>
                    <p aria-live="polite" style={{ minHeight: 18, fontSize: 12.5, fontWeight: 600, color: "#0b6e4c", marginTop: 8 }}>
                      {shareNote ?? ""}
                    </p>
                  </div>

                  <div style={{ marginTop: 14, borderTop: "1px solid var(--line)", paddingTop: 16 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                      <p className="font-display" style={{ fontSize: 14.5, fontWeight: 700, letterSpacing: "-0.01em" }}>
                        Your referral progress
                      </p>
                      {data.totalEarned > 0 && (
                        <span style={{ fontSize: 12, fontWeight: 650, padding: "5px 12px", borderRadius: 999, background: "#e6f6ef", color: "#0b6e4c" }}>
                          {data.totalEarned} bonus credits earned
                        </span>
                      )}
                    </div>
                    <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 18px" }}>
                      {stats.map(([labelText, value]) => (
                        <div key={labelText}>
                          <p style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.45 }}>{labelText}</p>
                          <p className="font-display" style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.01em", marginTop: 1 }}>
                            {value}
                          </p>
                        </div>
                      ))}
                    </div>
                    <p style={{ fontSize: 12, color: "var(--faint)", lineHeight: 1.6, marginTop: 14 }}>
                      A referral counts as completed only after your friend verifies their email and
                      finishes a first successful operation. Your bonus credits never expire.
                    </p>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
