"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useRef, useState } from "react";
import { Coins, ShieldCheck, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  fetchCreditQuote,
  reserveCredits,
  settleCredits,
  refundCredits,
  type CreditQuote,
} from "@/lib/credits/client";
import type { WorkloadInput } from "@/lib/credits/pricing";

export interface CreditSession {
  unlimited: boolean;
  reservationId: string | null;
  cost: number;
  settle: () => Promise<void>;
  refund: () => Promise<void>;
}

function unlimitedSession(): CreditSession {
  return {
    unlimited: true,
    reservationId: null,
    cost: 0,
    settle: async () => {},
    refund: async () => {},
  };
}

/**
 * Pre-processing credit gate for the tool workspaces.
 * - Guests and paid members: no charge, no modal (existing behaviour).
 * - Signed-in Free users: server quote first; when a charge applies the
 *   user sees the exact cost + breakdown and must confirm. Confirming
 *   reserves credits server-side; the caller settles on success and
 *   refunds on failure. Cancelling costs nothing.
 * - Credits API unreachable: fails OPEN (tools keep working offline,
 *   matching the legacy usage gate) — the reservation simply never
 *   happens and balances stay untouched. Documented in CREDITS.md.
 */
export function useCreditGate() {
  const { user } = useAuth();
  const [quote, setQuote] = useState<CreditQuote | null>(null);
  const pending = useRef<{
    workload: WorkloadInput;
    resolve: (v: CreditSession | { error: string } | null) => void;
  } | null>(null);

  const ask = useCallback(
    async (workload: WorkloadInput): Promise<CreditSession | { error: string } | null> => {
      if (!user) return unlimitedSession();
      const q = await fetchCreditQuote(workload).catch(() => null);
      if (!q) return unlimitedSession(); // offline/unconfigured: fail open
      if (q.unlimited || q.cost === 0) return unlimitedSession();
      if (q.insufficient) {
        const available = (q.dailyRemaining ?? 0) + (q.bonusBalance ?? 0);
        return {
          error: `This operation costs ${q.cost} credits, but you have ${available} available (${q.dailyRemaining ?? 0} daily + ${q.bonusBalance ?? 0} bonus). Daily credits refresh at midnight UTC — or upgrade to Pro for unlimited processing.`,
        };
      }
      return new Promise((resolve) => {
        pending.current = { workload, resolve };
        setQuote(q);
      });
    },
    [user]
  );

  const confirm = useCallback(async () => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    setQuote(null);
    const key = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `op-${Date.now()}-${Math.random()}`;
    const reserved = await reserveCredits(p.workload, key).catch(() => null);
    if (!reserved) {
      p.resolve({
        error:
          "We couldn’t reserve the credits for this operation (your balance may have just changed). Please check your balance and try again.",
      });
      return;
    }
    p.resolve({
      unlimited: false,
      reservationId: reserved.reservationId,
      cost: reserved.cost,
      settle: async () => { await settleCredits(reserved.reservationId).catch(() => false); },
      refund: async () => { await refundCredits(reserved.reservationId).catch(() => null); },
    });
  }, []);

  const cancel = useCallback(() => {
    const p = pending.current;
    pending.current = null;
    setQuote(null);
    p?.resolve(null);
  }, []);

  const dailyPart = quote ? Math.min(quote.cost, quote.dailyRemaining ?? 0) : 0;
  const bonusPart = quote ? quote.cost - dailyPart : 0;

  const modal = (
    <AnimatePresence>
      {quote && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={cancel}
            style={{ position: "fixed", inset: 0, background: "rgba(17,19,24,.5)", zIndex: 80 }}
          />
          <div style={{ position: "fixed", inset: 0, zIndex: 81, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, pointerEvents: "none" }}>
            <motion.div
              role="dialog" aria-modal="true" aria-labelledby="credit-title"
              initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.3, ease: [0.33, 1, 0.68, 1] }}
              style={{
                pointerEvents: "auto", width: "min(440px, 100%)", maxHeight: "calc(100dvh - 32px)",
                overflowY: "auto", background: "var(--surface)", border: "1px solid var(--line)",
                borderRadius: 24, boxShadow: "0 40px 80px -30px rgba(17,19,24,.5)", padding: 26,
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <p className="eyebrow" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Coins size={13} aria-hidden /> Credits
                  </p>
                  <h2 id="credit-title" className="font-display" style={{ fontSize: 21, fontWeight: 730, letterSpacing: "-0.02em", marginTop: 8 }}>
                    Confirm operation
                  </h2>
                </div>
                <button onClick={cancel} aria-label="Cancel operation" style={{ width: 38, height: 38, borderRadius: 999, border: "1px solid var(--line-2)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <X size={17} />
                </button>
              </div>

              <p style={{ marginTop: 16, fontSize: 15, lineHeight: 1.6, color: "var(--ink-2)" }}>
                This operation costs{" "}
                <strong style={{ fontWeight: 750, color: "var(--ink)" }}>{quote.cost} credits</strong>
                {dailyPart > 0 && <> ({dailyPart} daily{bonusPart > 0 ? ` + ${bonusPart} bonus` : ""})</>}.
                Credits are only deducted after processing succeeds — nothing is charged if it fails.
              </p>

              <ul style={{ marginTop: 14, display: "grid", gap: 7, listStyle: "none", padding: 0 }}>
                {quote.breakdown.map((line) => (
                  <li key={line.label} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13.5, color: "var(--muted)" }}>
                    <span>{line.label}</span>
                    <span style={{ fontWeight: 650, color: "var(--ink-2)", whiteSpace: "nowrap" }}>+{line.credits}</span>
                  </li>
                ))}
              </ul>

              <p style={{ marginTop: 16, fontSize: 12.5, lineHeight: 1.6, color: "var(--faint)", display: "flex", gap: 7 }}>
                <ShieldCheck size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden />
                <span>
                  Balance: {quote.dailyRemaining ?? 0} daily + {quote.bonusBalance ?? 0} bonus credits.
                  Daily credits refresh at midnight UTC; bonus credits never expire. Pro members process unlimited without credits.
                </span>
              </p>

              <div style={{ display: "flex", gap: 10, marginTop: 22, flexWrap: "wrap" }}>
                <button onClick={() => void confirm()} className="btn btn-blue" style={{ padding: "12px 20px", fontSize: 14.5, flex: 1, justifyContent: "center" }}>
                  Use {quote.cost} credits
                </button>
                <button onClick={cancel} className="btn btn-ghost" style={{ padding: "12px 20px", fontSize: 14.5 }}>
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );

  return { ask, modal };
}
