"use client";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, CreditCard, Loader2, ShieldCheck, X } from "lucide-react";
import type { PaidPlanId } from "@/lib/payments/plans";
import { refreshMembership } from "@/components/membership/useMembership";

interface PublicPlan {
  id: PaidPlanId;
  label: string;
  amountCents: number;
  currency: string;
  periodDays: number | null;
}
interface PublicConfig {
  mode: "disabled" | "test" | "live";
  keyId: string;
  plans: PublicPlan[];
  freeDailyLimit: number | null;
}

type Phase =
  | "loading-config"
  | "disabled"
  | "config-error"
  | "ready"
  | "creating-order"
  | "awaiting-payment"
  | "verifying"
  | "success"
  | "error";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

let scriptPromise: Promise<boolean> | null = null;
function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  scriptPromise ??= new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
  return scriptPromise;
}

function formatPrice(p: PublicPlan): string {
  const sym = p.currency.toUpperCase() === "USD" ? "$" : `${p.currency.toUpperCase()} `;
  const v = p.amountCents / 100;
  return Number.isInteger(v) ? `${sym}${v}` : `${sym}${v.toFixed(2)}`;
}

export default function CheckoutModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("loading-config");
  const [cfg, setCfg] = useState<PublicConfig | null>(null);
  const [planId, setPlanId] = useState<PaidPlanId>("pro_monthly");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMode, setSuccessMode] = useState<"test" | "live" | null>(null);
  const [periodEnd, setPeriodEnd] = useState<string | null>(null);
  const busy = phase === "creating-order" || phase === "verifying" || phase === "awaiting-payment";
  const settledRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    settledRef.current = false;
    setErrorMsg(null);
    setSuccessMode(null);
    setPeriodEnd(null);
    setPhase("loading-config");
    let cancelled = false;
    fetch("/api/payments/config", { credentials: "same-origin" })
      .then(async (r) => {
        const data = (await r.json().catch(() => null)) as PublicConfig | null;
        if (cancelled) return;
        if (!data || !Array.isArray(data.plans)) {
          setPhase("config-error");
          return;
        }
        setCfg(data);
        setPhase(data.mode === "disabled" ? "disabled" : "ready");
        if (data.plans.some((p) => p.id === "pro_yearly")) setPlanId("pro_monthly");
      })
      .catch(() => { if (!cancelled) setPhase("config-error"); });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !settledRef.current) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => { cancelled = true; document.removeEventListener("keydown", onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const startCheckout = async () => {
    if (!cfg || cfg.mode === "disabled") return;
    setPhase("creating-order");
    setErrorMsg(null);
    settledRef.current = false;

    const res = await fetch("/api/payments/checkout", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan: planId }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as {
      code?: string; message?: string; orderId?: string; amountCents?: number; currency?: string; keyId?: string; mode?: string;
      prefill?: { name?: string; email?: string };
    } | null;

    if (!res || !data?.orderId) {
      if (data?.code === "payments_not_configured") { setPhase("disabled"); return; }
      setErrorMsg(data?.message || "We couldn’t start checkout. Please try again.");
      setPhase("error");
      return;
    }

    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      setErrorMsg("The secure checkout couldn’t load. Check your connection and try again.");
      setPhase("error");
      return;
    }

    setPhase("awaiting-payment");
    const rzp = new window.Razorpay({
      key: data.keyId || cfg.keyId,
      order_id: data.orderId,
      amount: data.amountCents,
      currency: data.currency || "USD",
      name: "FileFlow",
      description: planId === "pro_yearly" ? "FileFlow Pro — Yearly" : "FileFlow Pro — Monthly",
      prefill: { name: data.prefill?.name || "", email: data.prefill?.email || "" },
      theme: { color: "#245bff" },
      modal: {
        ondismiss: () => {
          if (settledRef.current) return;
          settledRef.current = true;
          setErrorMsg("Checkout closed — no payment was completed.");
          setPhase("error");
        },
      },
      handler: async (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
        settledRef.current = true;
        setPhase("verifying");
        const vRes = await fetch("/api/payments/verify", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(resp),
        }).catch(() => null);
        const vData = (await vRes?.json().catch(() => null)) as { status?: string; mode?: "test" | "live"; periodEnd?: string | null; message?: string } | null;
        if (vRes?.ok && vData?.status === "activated") {
          setSuccessMode(vData.mode === "live" ? "live" : "test");
          setPeriodEnd(vData.periodEnd ?? null);
          setPhase("success");
          refreshMembership();
          onSuccess?.();
          return;
        }
        if (vRes?.status === 202) {
          setSuccessMode(data.mode === "live" ? "live" : "test");
          setPhase("success");
          refreshMembership();
          onSuccess?.();
          return;
        }
        setErrorMsg(vData?.message || "We couldn’t verify that payment. If money left your account, please contact support before trying again.");
        setPhase("error");
      },
    });
    rzp.open();
  };

  const close = () => { if (!busy) onClose(); };
  const monthly = cfg?.plans.find((p) => p.id === "pro_monthly");
  const yearly = cfg?.plans.find((p) => p.id === "pro_yearly");

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={close}
            style={{ position: "fixed", inset: 0, background: "rgba(17,19,24,.5)", zIndex: 80 }}
          />
          {/* Flex-centred shell: Framer animates transform on the panel, so
              centering must come from this wrapper, not translate(). */}
          <div style={{ position: "fixed", inset: 0, zIndex: 81, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, pointerEvents: "none" }}>
          <motion.div
            role="dialog" aria-modal="true" aria-labelledby="checkout-title"
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.3, ease: [0.33, 1, 0.68, 1] }}
            style={{
              pointerEvents: "auto",
              width: "min(440px, 100%)", maxHeight: "calc(100dvh - 32px)", overflowY: "auto",
              background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24,
              boxShadow: "0 40px 80px -30px rgba(17,19,24,.5)", padding: 26,
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
              <div>
                <p className="eyebrow">FileFlow Pro</p>
                <h2 id="checkout-title" className="font-display" style={{ fontSize: 22, fontWeight: 730, letterSpacing: "-0.02em", marginTop: 8 }}>
                  {phase === "success" ? "You’re on Pro" : "Upgrade to Pro"}
                </h2>
              </div>
              <button onClick={close} aria-label="Close checkout" style={{ width: 38, height: 38, borderRadius: 999, border: "1px solid var(--line-2)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <X size={17} />
              </button>
            </div>

            {cfg?.mode === "test" && phase !== "success" && (
              <p role="status" style={{ marginTop: 16, fontSize: 13, fontWeight: 650, color: "#7a4a00", background: "#fdf3e0", borderRadius: 12, padding: "10px 13px", lineHeight: 1.55 }}>
                Test mode — this uses Razorpay test keys. No real money moves and this is not a real purchase.
              </p>
            )}

            {phase === "loading-config" && (
              <p role="status" style={{ marginTop: 22, display: "flex", alignItems: "center", gap: 10, color: "var(--muted)", fontSize: 14.5 }}>
                <Loader2 size={18} style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} />
                <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                Checking payment availability…
              </p>
            )}

            {phase === "disabled" && (
              <div style={{ marginTop: 20 }}>
                <p style={{ fontSize: 14.5, lineHeight: 1.7, color: "var(--muted)" }}>
                  Pro billing isn’t open yet — nothing is charged today. The free plan keeps covering everyday
                  files, and Pro (priority processing, larger limits, batch tasks) arrives as soon as payments
                  launch. You’ll be able to upgrade right from here.
                </p>
                <button onClick={close} className="btn btn-dark" style={{ marginTop: 20, padding: "12px 20px", fontSize: 14 }}>
                  Got it
                </button>
              </div>
            )}

            {phase === "config-error" && (
              <div style={{ marginTop: 20 }}>
                <p role="alert" style={{ fontSize: 14.5, lineHeight: 1.7, color: "#b3261e" }}>
                  We couldn’t load payment options right now. Please try again in a moment.
                </p>
                <button onClick={close} className="btn btn-dark" style={{ marginTop: 16, padding: "12px 20px", fontSize: 14 }}>Close</button>
              </div>
            )}

            {(phase === "ready" || phase === "creating-order" || phase === "awaiting-payment" || phase === "verifying" || phase === "error") && cfg && (
              <div style={{ marginTop: 20 }}>
                <div role="radiogroup" aria-label="Choose a plan" style={{ display: "grid", gap: 10 }}>
                  {[
                    { p: monthly, note: "Billed monthly" },
                    { p: yearly, note: "Billed yearly · 2 months free" },
                  ].filter((x) => x.p).map(({ p, note }) => {
                    const plan = p!;
                    const selected = planId === plan.id;
                    return (
                      <button
                        key={plan.id} role="radio" aria-checked={selected} disabled={busy}
                        onClick={() => setPlanId(plan.id)}
                        style={{
                          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, textAlign: "left",
                          padding: "16px 18px", borderRadius: 16, cursor: busy ? "default" : "pointer",
                          border: `1.5px solid ${selected ? "var(--blue)" : "var(--line)"}`,
                          background: selected ? "rgba(36,91,255,.06)" : "var(--surface)",
                        }}
                      >
                        <span>
                          <span style={{ display: "block", fontSize: 15, fontWeight: 700 }}>{plan.label}</span>
                          <span style={{ display: "block", fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>{note}</span>
                        </span>
                        <span className="font-display" style={{ fontSize: 19, fontWeight: 720 }}>
                          {formatPrice(plan)}
                          <span style={{ fontSize: 12.5, fontWeight: 550, color: "var(--muted)" }}> {plan.id === "pro_yearly" ? "/ year" : "/ month"}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {phase === "error" && errorMsg && (
                  <p role="alert" style={{ marginTop: 16, fontSize: 13.5, lineHeight: 1.6, color: "#b3261e", background: "#fdeceb", borderRadius: 12, padding: "11px 14px" }}>
                    {errorMsg}
                  </p>
                )}

                <button
                  onClick={() => void startCheckout()}
                  disabled={busy}
                  className="btn btn-blue"
                  style={{ marginTop: 20, width: "100%", justifyContent: "center", padding: "14px 20px", fontSize: 15, opacity: busy ? 0.75 : 1 }}
                >
                  {phase === "creating-order" || phase === "verifying" ? <Loader2 size={17} style={{ animation: "spin 1s linear infinite" }} /> : <CreditCard size={17} />}
                  {phase === "creating-order" ? "Creating secure order…" : phase === "verifying" ? "Verifying payment…" : phase === "awaiting-payment" ? "Waiting for payment…" : cfg.mode === "test" ? "Continue to test checkout" : "Continue to secure checkout"}
                </button>
                <p style={{ marginTop: 12, fontSize: 12.5, lineHeight: 1.6, color: "var(--faint)", display: "flex", gap: 7, alignItems: "flex-start" }}>
                  <ShieldCheck size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  Payments are processed by Razorpay. FileFlow never sees or stores your card details, and Pro activates only after the payment is verified on our server.
                </p>
              </div>
            )}

            {phase === "success" && (
              <div style={{ marginTop: 22, textAlign: "center" }}>
                <span style={{ display: "inline-flex", width: 56, height: 56, borderRadius: 999, background: "#e6f6ef", color: "#0b7a52", alignItems: "center", justifyContent: "center" }}>
                  <BadgeCheck size={28} />
                </span>
                <p style={{ marginTop: 16, fontSize: 15, lineHeight: 1.65, color: "var(--ink-2)" }}>
                  {successMode === "live"
                    ? "Your Pro subscription is active. Unlimited conversions are unlocked on this account."
                    : "Test payment verified — this activated Pro in test mode only. No real payment was taken."}
                </p>
                {periodEnd && (
                  <p style={{ marginTop: 8, fontSize: 13.5, color: "var(--muted)" }}>
                    Active until {new Date(periodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}.
                  </p>
                )}
                <button onClick={() => { onClose(); }} className="btn btn-dark" style={{ marginTop: 20, padding: "12px 22px", fontSize: 14 }}>
                  Done
                </button>
                <p style={{ marginTop: 14, fontSize: 13 }}>
                  <Link href="/app" onClick={onClose} style={{ color: "var(--blue)", fontWeight: 650 }}>Go to your dashboard</Link>
                </p>
              </div>
            )}
          </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}
