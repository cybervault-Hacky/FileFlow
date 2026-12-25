"use client";
import { motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Gift, Loader2, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { fetchMyReferral, type ReferralMe } from "@/lib/credits/client";

/**
 * Referral card: personal invite link, progress by status, and total
 * bonus credits earned. The inviter earns 40 bonus credits only after
 * the invited friend verifies their email AND completes a first
 * successful operation (server-enforced — see lib/credits/referral.ts).
 */
export default function ReferralCard() {
  const { user, configured } = useAuth();
  const [data, setData] = useState<ReferralMe | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setState("loading");
    const next = await fetchMyReferral();
    if (next) {
      setData(next);
      setState("ready");
    } else {
      setState("error");
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  if (!configured || !user) return null;

  const link =
    data && typeof window !== "undefined" ? `${window.location.origin}${data.signupPath}` : "";

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <motion.section
      aria-label="Invite friends and earn credits"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.15, ease: [0.33, 1, 0.68, 1] }}
      style={{ marginTop: 18, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24, padding: "clamp(20px,3vw,26px)" }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 className="font-display" style={{ fontSize: 19, fontWeight: 700, letterSpacing: "-0.02em", display: "flex", alignItems: "center", gap: 10 }}>
          <Gift size={19} style={{ color: "var(--blue)" }} /> Invite friends, earn 40 credits
        </h2>
        {state === "ready" && data && (
          <span style={{ fontSize: 12, fontWeight: 650, padding: "5px 12px", borderRadius: 999, background: "#e6f6ef", color: "#0b6e4c" }}>
            {data.totalEarned} bonus credits earned
          </span>
        )}
      </div>

      {state === "loading" && (
        <p role="status" style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 10, color: "var(--muted)", fontSize: 14 }}>
          <Loader2 size={17} style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          Loading your referral link…
        </p>
      )}

      {state === "error" && (
        <p role="alert" style={{ marginTop: 16, fontSize: 13.5, color: "var(--muted)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          We couldn’t load your referral link right now.
          <button onClick={() => void load()} className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }}>
            <RefreshCw size={14} /> Retry
          </button>
        </p>
      )}

      {state === "ready" && data && (
        <>
          <p style={{ marginTop: 12, fontSize: 14, lineHeight: 1.65, color: "var(--ink-2)", maxWidth: 640 }}>
            Share your link. When a friend signs up with it, verifies their email, and completes
            their first successful operation, you receive <strong style={{ fontWeight: 700 }}>40 bonus credits</strong> —
            yours never expire.
          </p>
          <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <code style={{ flex: 1, minWidth: 220, fontSize: 13, padding: "11px 14px", borderRadius: 12, border: "1px solid var(--line)", background: "var(--bg-soft)", color: "var(--ink-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {link}
            </code>
            <button onClick={() => void copy()} className="btn btn-dark" style={{ padding: "11px 18px", fontSize: 13.5 }}>
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <div style={{ marginTop: 16, display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13, color: "var(--muted)" }}>
            <span>Invited: <strong style={{ color: "var(--ink-2)" }}>{data.invitedCount}</strong></span>
            <span>Completed: <strong style={{ color: "var(--ink-2)" }}>{data.completedCount}</strong></span>
            <span>Waiting for email verification: <strong style={{ color: "var(--ink-2)" }}>{data.waitingVerificationCount}</strong></span>
            <span>Waiting for first operation: <strong style={{ color: "var(--ink-2)" }}>{data.waitingOperationCount}</strong></span>
          </div>
        </>
      )}
    </motion.section>
  );
}
