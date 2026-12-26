"use client";
import { motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Gauge, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { fetchUsageStatus, type UsageStatusInfo } from "@/lib/usage/client";
import { fetchCreditStatus, type CreditStatusInfo } from "@/lib/credits/client";
import CheckoutModal from "@/components/payments/CheckoutModal";
import QrPaymentModal from "@/components/payments/QrPaymentModal";
import { BILLING_UNAVAILABLE_PATH } from "@/lib/billing";
import MembershipBadge from "@/components/membership/MembershipBadge";

function txLabel(tx: CreditStatusInfo["recentTransactions"][number]): string {
  if (tx.reason === "referral_reward") return `+${tx.delta} bonus credits · referral reward`;
  if (tx.reason === "redeem_code") return `+${tx.delta} bonus credits · redeem code`;
  if (tx.reason === "consume") return `${tx.delta} credits · ${tx.tool_type ?? "operation"} (${tx.bucket})`;
  if (tx.reason === "release") return `Reservation released · no charge (${tx.bucket})`;
  return `Credits reserved (${tx.bucket})`;
}

function planLabel(s: UsageStatusInfo): string {
  if (s.plan === "pro_monthly") return "Pro Monthly";
  if (s.plan === "pro_yearly") return "Pro Yearly";
  return "Free";
}

const chip: React.CSSProperties = {
  fontSize: 12, fontWeight: 650, padding: "5px 12px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 6,
};

/**
 * Dashboard plan & usage card. The server (/api/usage + /api/credits) is
 * the source of truth for plan, credit balances and recent transactions. Guests see a sign-in
 * prompt; API failures show an honest retry state instead of fake numbers.
 */
export default function UsageCard() {
  const { user, configured } = useAuth();
  const [status, setStatus] = useState<UsageStatusInfo | null>(null);
  const [credits, setCredits] = useState<CreditStatusInfo | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [qrPaymentOpen, setQrPaymentOpen] = useState(false);

  const load = useCallback(async () => {
    setState("loading");
    const next = await fetchUsageStatus();
    if (next) {
      setStatus(next);
      setState("ready");
      // Credit balances are additive — failure keeps the legacy ops view.
      // Developer is unlimited with no ledger activity to show.
      if (next.identityTier !== "developer") {
        fetchCreditStatus().then((c) => { if (c) setCredits(c); }).catch(() => null);
      }
    } else {
      setState("error");
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const creditsExhausted = credits
    ? credits.dailyRemaining + credits.bonusBalance <= 0
    : (status?.exhausted ?? false);
  const dailyPct = credits && credits.dailyGranted
    ? Math.min(100, ((credits.dailyGranted - credits.dailyRemaining) / credits.dailyGranted) * 100)
    : status?.dailyLimit
      ? Math.min(100, (status.usedToday / status.dailyLimit) * 100)
      : 0;

  if (!configured) return null;

  return (
    <motion.section
      aria-label="Your plan and usage"
      initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.1, ease: [0.33, 1, 0.68, 1] }}
      style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24, padding: "clamp(20px,3vw,26px)" }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <h2 className="font-display" style={{ fontSize: 19, fontWeight: 700, letterSpacing: "-0.02em", display: "flex", alignItems: "center", gap: 10 }}>
            <Gauge size={19} style={{ color: "var(--blue)" }} /> Your plan &amp; usage
          </h2>
          {!user && (
            <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 8, lineHeight: 1.6, maxWidth: 520 }}>
              You’re on the Free plan locally. Sign in to track your daily usage here and sync it across devices.
            </p>
          )}
        </div>
        {user && status && state === "ready" && (
          <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {status.plan === "free" && status.identityTier !== "developer" ? (
              <span style={{ ...chip, background: "var(--bg-soft)", color: "var(--ink-2)" }}>
                {planLabel(status)}
              </span>
            ) : (
              <MembershipBadge tier={status.identityTier ?? "pro"} size="md" />
            )}
            {status.plan !== "free" && status.subscriptionMode === "test" && (
              <span style={{ ...chip, background: "#fdf3e0", color: "#9a6a0a" }}>TEST MODE</span>
            )}
          </span>
        )}
        {!user && (
          <Link href="/login?next=/app" className="btn btn-dark" style={{ padding: "11px 18px", fontSize: 13.5 }}>
            Sign in
          </Link>
        )}
      </div>

      {user && state === "loading" && (
        <p role="status" style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 10, color: "var(--muted)", fontSize: 14 }}>
          <Loader2 size={17} style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          Loading your usage…
        </p>
      )}

      {user && state === "error" && (
        <div style={{ marginTop: 16, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <p role="alert" style={{ fontSize: 13.5, color: "var(--muted)" }}>
            We couldn’t load your usage right now — your tools still work as usual.
          </p>
          <button onClick={() => void load()} className="btn btn-ghost" style={{ padding: "9px 15px", fontSize: 13 }}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {user && state === "ready" && status && (
        <div style={{ marginTop: 18 }}>
          {status.plan === "free" && status.dailyLimit !== null ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                <p style={{ fontSize: 14.5, color: "var(--ink-2)" }}>
                  {credits ? (<><strong style={{ fontWeight: 700 }}>{credits.dailyRemaining} daily credits left</strong> of {credits.dailyGranted} · {credits.bonusBalance} bonus credits</>) : (<><strong style={{ fontWeight: 700 }}>{status.usedToday} of {status.dailyLimit}</strong> free conversions used today</>)}
                  {!credits && status.remaining !== null && (
                    <> · <span style={{ color: status.exhausted ? "#b3261e" : "#0b6e4c", fontWeight: 650 }}>{status.remaining} left</span></>
                  )}
                </p>
                <p style={{ fontSize: 12.5, color: "var(--faint)" }}>
                  Daily credits reset {new Date(credits?.nextResetAt ?? status.resetAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} (UTC)
                </p>
              </div>
              <div aria-hidden style={{ marginTop: 12, height: 8, borderRadius: 999, background: "var(--bg-soft)", overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${dailyPct}%`, background: creditsExhausted ? "#b3261e" : "var(--blue)", borderRadius: 999, transition: "width .5s var(--ease-out)" }} />
              </div>
              {creditsExhausted && (
                <p role="status" style={{ marginTop: 12, fontSize: 13.5, color: "#b3261e", fontWeight: 600 }}>
                  Today’s free credits are used up. Daily credits refresh at midnight UTC — or upgrade to Pro for unlimited conversions.
                </p>
              )}
              {credits && credits.recentTransactions.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)" }}>Recent credit activity</p>
                  <ul style={{ marginTop: 8, display: "grid", gap: 5, listStyle: "none", padding: 0 }}>
                    {credits.recentTransactions.slice(0, 5).map((tx) => (
                      <li key={tx.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, color: "var(--muted)", flexWrap: "wrap" }}>
                        <span>{txLabel(tx)}</span>
                        <span>{new Date(tx.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p style={{ fontSize: 14.5, color: "var(--ink-2)", lineHeight: 1.65 }}>
              {status.identityTier === "developer" ? (
                <><strong style={{ fontWeight: 700 }}>Unlimited everything</strong> with Developer access — credits are never deducted.
                {status.usedToday > 0 && <> ({status.usedToday} operations today.)</>}</>
              ) : (
                <><strong style={{ fontWeight: 700 }}>Unlimited conversions</strong> on your Pro plan.
                {status.usedToday > 0 && <> ({status.usedToday} used today.)</>}
                {status.periodEnd && (
                  <> Active until <strong style={{ fontWeight: 650 }}>{new Date(status.periodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}</strong>.</>
                )}</>
              )}
            </p>
          )}

          {status.plan === "free" && status.identityTier !== "developer" && (
            /* QR-BILLING: Opens the dedicated QR payment modal with instant verification.
               BILLING_UNAVAILABLE_PATH is retained as fallback configuration. */
            <button
              type="button"
              onClick={() => setQrPaymentOpen(true)}
              data-fallback-path={BILLING_UNAVAILABLE_PATH}
              className="btn btn-blue"
              style={{ marginTop: 18, padding: "12px 20px", fontSize: 14, display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer", border: "none" }}
            >
              <Sparkles size={16} /> Upgrade to Pro
            </button>
          )}
        </div>
      )}

      <QrPaymentModal open={qrPaymentOpen} onClose={() => setQrPaymentOpen(false)} onSuccess={() => void load()} />
      <CheckoutModal open={checkoutOpen} onClose={() => setCheckoutOpen(false)} onSuccess={() => void load()} />
    </motion.section>
  );
}
