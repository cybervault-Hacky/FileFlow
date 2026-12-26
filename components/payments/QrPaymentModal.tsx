"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Info,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  AlertTriangle,
  Clock,
} from "lucide-react";
import type { PaidPlanId } from "@/lib/payments/plans";
import type {
  PublicQrConfig,
  QrPaymentOrder,
  QrPaymentStatus,
} from "@/lib/payments/qr/types";
import {
  QR_STATUS_DESCRIPTIONS,
  QR_STATUS_LABELS,
} from "@/lib/payments/qr/types";
import { refreshMembership } from "@/components/membership/useMembership";

interface QrPaymentModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  defaultPlan?: PaidPlanId;
}

export default function QrPaymentModal({
  open,
  onClose,
  onSuccess,
  defaultPlan = "pro_monthly",
}: QrPaymentModalProps) {
  const [config, setConfig] = useState<PublicQrConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);

  const [selectedPlan, setSelectedPlan] = useState<PaidPlanId>(defaultPlan);
  const [order, setOrder] = useState<QrPaymentOrder | null>(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  const [utrInput, setUtrInput] = useState("");
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccessMsg, setSubmitSuccessMsg] = useState<string | null>(null);

  const [copiedOrder, setCopiedOrder] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [polling, setPolling] = useState(false);

  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Load public QR configuration on modal open
  useEffect(() => {
    if (!open) {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      return;
    }

    setConfigLoading(true);
    setConfigError(null);
    setOrder(null);
    setUtrInput("");
    setSubmitError(null);
    setSubmitSuccessMsg(null);

    fetch("/api/payments/qr/config", { credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Unable to load payment configuration.");
        const data = (await res.json()) as PublicQrConfig;
        setConfig(data);
      })
      .catch((err) => {
        setConfigError(err.message || "Failed to load payment options.");
      })
      .finally(() => {
        setConfigLoading(false);
      });
  }, [open]);

  // Create an order when configuration is loaded and no order exists yet
  const handleInitiateOrder = async (planToUse = selectedPlan) => {
    setOrderLoading(true);
    setOrderError(null);
    try {
      const res = await fetch("/api/payments/qr/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ plan: planToUse }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.order) {
        throw new Error(data.error || "Could not initiate payment order.");
      }
      setOrder(data.order);
      setUtrInput("");
      setSubmitError(null);
      setSubmitSuccessMsg(null);
    } catch (err: any) {
      setOrderError(err.message || "Payment request failed.");
    } finally {
      setOrderLoading(false);
    }
  };

  // Start status polling when order is submitted or under review
  useEffect(() => {
    if (!order) return;

    const needsPolling =
      order.status === "submitted" ||
      order.status === "verifying" ||
      order.status === "manual_review";

    if (needsPolling) {
      setPolling(true);
      pollIntervalRef.current = setInterval(async () => {
        try {
          const res = await fetch(`/api/payments/qr/order/${order.orderId}`, {
            credentials: "same-origin",
          });
          const data = await res.json();
          if (res.ok && data.ok && data.order) {
            setOrder(data.order);
            if (data.order.status === "successful") {
              if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
              setPolling(false);
              refreshMembership();
              onSuccess?.();
            } else if (data.order.status === "failed" || data.order.status === "expired") {
              if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
              setPolling(false);
            }
          }
        } catch {
          /* transient polling error ignored */
        }
      }, 4000);
    } else {
      setPolling(false);
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    }

    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [order?.status, order?.orderId, onSuccess]);

  // Submit UTR / transaction reference
  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    if (!utrInput.trim()) {
      setSubmitError("Please enter the transaction reference / UTR from your payment app.");
      return;
    }

    setSubmittingUtr(true);
    setSubmitError(null);
    setSubmitSuccessMsg(null);

    try {
      const res = await fetch("/api/payments/qr/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          orderId: order.orderId,
          transactionReference: utrInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Unable to submit transaction details.");
      }
      setOrder(data.order);
      setSubmitSuccessMsg(
        data.message ||
          "Payment reference submitted! Your transaction is queued for verification against merchant records."
      );
    } catch (err: any) {
      setSubmitError(err.message || "Failed to submit transaction reference.");
    } finally {
      setSubmittingUtr(false);
    }
  };

  const handleCopyOrderId = () => {
    if (!order) return;
    navigator.clipboard.writeText(order.orderId);
    setCopiedOrder(true);
    setTimeout(() => setCopiedOrder(false), 2000);
  };

  const handleCopyAmount = () => {
    if (!order) return;
    navigator.clipboard.writeText(String(order.amount));
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleSelectPlan = (planId: PaidPlanId) => {
    setSelectedPlan(planId);
    if (order && order.status === "awaiting_payment") {
      void handleInitiateOrder(planId);
    }
  };

  if (!open) return null;

  const currentPlanDef = config?.plans.find((p) => p.id === selectedPlan) || config?.plans[0];

  return (
    <AnimatePresence>
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 9999,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "16px",
          background: "rgba(10, 12, 16, 0.72)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          style={{
            position: "relative",
            width: "100%",
            maxWidth: 580,
            maxHeight: "92vh",
            overflowY: "auto",
            borderRadius: 20,
            border: "1px solid var(--line, #e2e8f0)",
            background: "var(--surface, #ffffff)",
            color: "var(--ink, #0f172a)",
            boxShadow: "0 24px 60px -12px rgba(0, 0, 0, 0.35)",
            padding: "24px 28px",
          }}
        >
          {/* Header */}
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 32,
                    height: 32,
                    borderRadius: 10,
                    background: "rgba(36, 91, 255, 0.12)",
                    color: "var(--blue, #245bff)",
                  }}
                >
                  <Sparkles size={18} />
                </span>
                <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0, letterSpacing: "-0.01em" }}>
                  Upgrade to FileFlow Pro
                </h2>
              </div>
              <p style={{ margin: "4px 0 0 40px", fontSize: 13.5, color: "var(--muted, #64748b)" }}>
                Instant unlimited operations, larger files, and batch processing.
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Close checkout"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 32,
                height: 32,
                borderRadius: 8,
                border: "none",
                background: "transparent",
                color: "var(--muted, #64748b)",
                cursor: "pointer",
              }}
            >
              <X size={20} />
            </button>
          </div>

          {/* Test mode banner */}
          {config?.testMode && (
            <div
              style={{
                marginTop: 16,
                padding: "10px 14px",
                borderRadius: 12,
                background: "#fef3c7",
                border: "1px solid #fde68a",
                color: "#92400e",
                fontSize: 13,
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <ShieldAlert size={16} style={{ flexShrink: 0 }} />
              <span>
                <strong>TEST MODE ACTIVE:</strong> Pro monthly temporary test price is ₹1 INR.
                Activates a verified test entitlement without moving production funds.
              </span>
            </div>
          )}

          {/* Loading Configuration State */}
          {configLoading && (
            <div style={{ padding: "48px 0", textAlign: "center", color: "var(--muted, #64748b)" }}>
              <Loader2 size={32} style={{ animation: "spin 1s linear infinite", margin: "0 auto 12px", color: "var(--blue, #245bff)" }} />
              <p style={{ fontSize: 14 }}>Loading secure payment options…</p>
            </div>
          )}

          {/* Configuration Error State */}
          {configError && !configLoading && (
            <div
              style={{
                marginTop: 20,
                padding: "18px 20px",
                borderRadius: 14,
                background: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#991b1b",
              }}
            >
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <AlertTriangle size={20} />
                <h4 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Payment Options Unavailable</h4>
              </div>
              <p style={{ margin: "8px 0 0 30px", fontSize: 13.5, lineHeight: 1.5 }}>
                {configError}
              </p>
              <button
                onClick={onClose}
                className="btn btn-dark"
                style={{ marginTop: 16, marginLeft: 30, padding: "8px 16px", fontSize: 13 }}
              >
                Close
              </button>
            </div>
          )}

          {/* Disabled / Maintenance State */}
          {config && (!config.isEnabled || config.availability !== "active") && (
            <div
              style={{
                marginTop: 20,
                padding: "20px",
                borderRadius: 14,
                background: "var(--surface-subtle, #f8fafc)",
                border: "1px solid var(--line, #e2e8f0)",
                textAlign: "center",
              }}
            >
              <Clock size={36} style={{ color: "var(--muted, #64748b)", margin: "0 auto 12px" }} />
              <h3 style={{ fontSize: 17, fontWeight: 600, margin: "0 0 8px" }}>
                {config.availability === "maintenance" ? "Payments Under Maintenance" : "Payments Launching Soon"}
              </h3>
              <p style={{ fontSize: 14, color: "var(--muted, #64748b)", lineHeight: 1.6, maxWidth: 440, margin: "0 auto" }}>
                {config.availability === "maintenance"
                  ? "QR payments are undergoing scheduled maintenance. Please check back in a few minutes."
                  : "Direct payments are not open yet. Free tools remain unlimited for your daily operations."}
              </p>
              <button
                onClick={onClose}
                className="btn btn-dark"
                style={{ marginTop: 20, padding: "10px 22px", fontSize: 14 }}
              >
                Got It
              </button>
            </div>
          )}

          {/* Active Flow */}
          {config && config.isEnabled && config.availability === "active" && (
            <div style={{ marginTop: 18 }}>
              {/* Step 1: Plan Selector */}
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(config.plans.length, 3)}, 1fr)`, gap: 10 }}>
                {config.plans.map((p) => {
                  const selected = selectedPlan === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectPlan(p.id)}
                      style={{
                        padding: "12px 14px",
                        borderRadius: 14,
                        border: `2px solid ${selected ? "var(--blue, #245bff)" : "var(--line, #e2e8f0)"}`,
                        background: selected ? "rgba(36, 91, 255, 0.05)" : "transparent",
                        textAlign: "left",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 13.5, fontWeight: 650, color: "var(--ink, #0f172a)" }}>
                          {p.label.split("(")[0].trim()}
                        </span>
                        {selected && <Check size={15} style={{ color: "var(--blue, #245bff)" }} />}
                      </div>
                      <div style={{ marginTop: 4, display: "flex", alignItems: "baseline", gap: 4 }}>
                        <span style={{ fontSize: 18, fontWeight: 800, color: "var(--ink, #0f172a)" }}>
                          ₹{p.amount}
                        </span>
                        <span style={{ fontSize: 11.5, color: "var(--muted, #64748b)" }}>
                          /{p.periodDays === 365 ? "year" : "mo"}
                        </span>
                      </div>
                      {p.testPrice && (
                        <div
                          style={{
                            marginTop: 3,
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: "#b45309",
                            textTransform: "uppercase",
                          }}
                        >
                          TEST PRICE
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Step 2: Order Generation Button (if no order yet) */}
              {!order && (
                <div style={{ marginTop: 20, textAlign: "center" }}>
                  <button
                    onClick={() => handleInitiateOrder()}
                    disabled={orderLoading}
                    className="btn btn-blue"
                    style={{
                      width: "100%",
                      padding: "14px",
                      fontSize: 15,
                      fontWeight: 650,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                    }}
                  >
                    {orderLoading ? (
                      <>
                        <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
                        Generating Payment QR…
                      </>
                    ) : (
                      <>
                        <QrCode size={18} />
                        Continue to QR Payment (₹{currentPlanDef?.amount})
                      </>
                    )}
                  </button>
                  {orderError && (
                    <p style={{ marginTop: 10, fontSize: 13, color: "#dc2626" }}>{orderError}</p>
                  )}
                </div>
              )}

              {/* Step 3: Payment Screen with QR Code and Reference */}
              {order && (
                <div style={{ marginTop: 16 }}>
                  {/* Order Details Bar */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "10px 14px",
                      borderRadius: 12,
                      background: "var(--surface-subtle, #f8fafc)",
                      border: "1px solid var(--line, #e2e8f0)",
                      fontSize: 13,
                    }}
                  >
                    <div>
                      <span style={{ color: "var(--muted, #64748b)" }}>Order Reference: </span>
                      <strong style={{ fontFamily: "monospace", fontSize: 13.5 }}>{order.orderId}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyOrderId}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        border: "none",
                        background: "transparent",
                        color: "var(--blue, #245bff)",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {copiedOrder ? <Check size={14} /> : <Copy size={14} />}
                      {copiedOrder ? "Copied" : "Copy ID"}
                    </button>
                  </div>

                  {/* QR Presentation Card */}
                  <div
                    style={{
                      marginTop: 14,
                      padding: "20px",
                      borderRadius: 16,
                      border: "1px solid var(--line, #e2e8f0)",
                      background: "#fafafa",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      textAlign: "center",
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--muted, #64748b)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>
                      {config.accountDisplayLabel || "FileFlow Subscription"}
                    </div>

                    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 10px", borderRadius: 999, background: "rgba(36, 91, 255, 0.08)", color: "var(--blue, #245bff)", fontSize: 12, fontWeight: 700, marginBottom: 10 }}>
                      <span>{currentPlanDef?.label.split("(")[0].trim()}</span>
                      <span>·</span>
                      <span>Common UPI QR for all plans</span>
                    </div>

                    <div style={{ fontSize: 26, fontWeight: 800, color: "var(--ink, #0f172a)", marginBottom: 14 }}>
                      Exact Amount: ₹{order.amount}
                      <button
                        type="button"
                        onClick={handleCopyAmount}
                        title="Copy exact amount"
                        style={{
                          marginLeft: 8,
                          verticalAlign: "middle",
                          border: "none",
                          background: "none",
                          cursor: "pointer",
                          color: "var(--muted, #64748b)",
                        }}
                      >
                        {copiedUpi ? <Check size={16} /> : <Copy size={16} />}
                      </button>
                    </div>

                    {/* QR Code Container */}
                    <div
                      style={{
                        width: 220,
                        height: 220,
                        borderRadius: 16,
                        background: "#ffffff",
                        padding: 12,
                        boxShadow: "0 4px 16px rgba(0,0,0,0.06)",
                        border: "1px solid #e2e8f0",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        position: "relative",
                        overflow: "hidden",
                      }}
                    >
                      {config.configured && config.qrImageUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={config.qrImageUrl}
                          alt="FileFlow UPI Payment QR"
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "contain",
                            borderRadius: 8,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            textAlign: "center",
                            padding: "16px",
                            color: "var(--muted, #64748b)",
                          }}
                        >
                          <QrCode size={48} style={{ opacity: 0.35, margin: "0 auto 8px" }} />
                          <div style={{ fontSize: 13, fontWeight: 600 }}>QR Configuration Pending</div>
                          <div style={{ fontSize: 11, marginTop: 4, lineHeight: 1.4 }}>
                            Payment QR image is being prepared by the administrator.
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Instructions */}
                    <p
                      style={{
                        marginTop: 14,
                        fontSize: 13,
                        lineHeight: 1.5,
                        color: "var(--muted, #64748b)",
                        maxWidth: 420,
                      }}
                    >
                      {config.paymentInstructions ||
                        "Scan this QR using Google Pay, PhonePe, Paytm, or any UPI app. Make the exact transfer, then enter the 12-digit UTR below."}
                    </p>
                  </div>

                  {/* Status Indicator */}
                  <div
                    style={{
                      marginTop: 14,
                      padding: "12px 16px",
                      borderRadius: 12,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      background:
                        order.status === "successful"
                          ? "#ecfdf5"
                          : order.status === "failed"
                          ? "#fef2f2"
                          : order.status === "manual_review" || order.status === "submitted"
                          ? "#eff6ff"
                          : "#f8fafc",
                      border: `1px solid ${
                        order.status === "successful"
                          ? "#a7f3d0"
                          : order.status === "failed"
                          ? "#fecaca"
                          : order.status === "manual_review" || order.status === "submitted"
                          ? "#bfdbfe"
                          : "#e2e8f0"
                      }`,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {order.status === "successful" ? (
                        <CheckCircle2 size={18} style={{ color: "#059669" }} />
                      ) : order.status === "failed" ? (
                        <AlertTriangle size={18} style={{ color: "#dc2626" }} />
                      ) : order.status === "manual_review" || order.status === "submitted" ? (
                        <Loader2 size={18} style={{ color: "#2563eb", animation: "spin 2s linear infinite" }} />
                      ) : (
                        <Clock size={18} style={{ color: "#64748b" }} />
                      )}
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                          Status: {QR_STATUS_LABELS[order.status] || order.status}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--muted, #64748b)", marginTop: 2 }}>
                          {QR_STATUS_DESCRIPTIONS[order.status]}
                        </div>
                      </div>
                    </div>
                    {polling && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: "#2563eb",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <RefreshCw size={12} style={{ animation: "spin 2s linear infinite" }} /> Polling
                      </span>
                    )}
                  </div>

                  {/* Successful state display */}
                  {order.status === "successful" && (
                    <div
                      style={{
                        marginTop: 16,
                        textAlign: "center",
                        padding: "16px",
                        background: "#ecfdf5",
                        borderRadius: 14,
                        border: "1px solid #a7f3d0",
                      }}
                    >
                      <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#065f46" }}>
                        Membership Activated!
                      </h4>
                      <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "#047857" }}>
                        Your FileFlow Pro subscription is now active with unlimited tool operations.
                      </p>
                      <button
                        onClick={onClose}
                        className="btn btn-dark"
                        style={{ marginTop: 14, padding: "10px 24px", fontSize: 14 }}
                      >
                        Done
                      </button>
                    </div>
                  )}

                  {/* UTR Input Form (shown if awaiting payment, submitted, or manual review) */}
                  {order.status !== "successful" && order.status !== "expired" && (
                    <form onSubmit={handleSubmitUtr} style={{ marginTop: 16 }}>
                      <label
                        htmlFor="utrInput"
                        style={{
                          display: "block",
                          fontSize: 13,
                          fontWeight: 650,
                          marginBottom: 6,
                          color: "var(--ink, #0f172a)",
                        }}
                      >
                        Transaction Reference / UTR Number
                      </label>
                      <div style={{ display: "flex", gap: 8 }}>
                        <input
                          id="utrInput"
                          type="text"
                          value={utrInput}
                          onChange={(e) => setUtrInput(e.target.value)}
                          placeholder="e.g. 436218992011 (12 digits)"
                          disabled={submittingUtr}
                          style={{
                            flex: 1,
                            padding: "12px 14px",
                            borderRadius: 10,
                            border: "1px solid var(--line, #cbd5e1)",
                            background: "var(--surface, #ffffff)",
                            fontSize: 14,
                            color: "var(--ink, #0f172a)",
                            fontFamily: "monospace",
                          }}
                        />
                        <button
                          type="submit"
                          disabled={submittingUtr || !utrInput.trim()}
                          className="btn btn-blue"
                          style={{
                            padding: "12px 20px",
                            fontSize: 14,
                            fontWeight: 600,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {submittingUtr ? (
                            <>
                              <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />
                              Submitting…
                            </>
                          ) : (
                            "Submit Details"
                          )}
                        </button>
                      </div>

                      {submitError && (
                        <p style={{ marginTop: 8, fontSize: 13, color: "#dc2626" }}>{submitError}</p>
                      )}
                      {submitSuccessMsg && (
                        <p style={{ marginTop: 8, fontSize: 13, color: "#16a34a" }}>{submitSuccessMsg}</p>
                      )}

                      <p
                        style={{
                          marginTop: 10,
                          fontSize: 12,
                          color: "var(--muted, #64748b)",
                          lineHeight: 1.5,
                        }}
                      >
                        Find the 12-digit UTR or UPI Reference ID in your bank or payment app receipt after completing payment.
                      </p>
                    </form>
                  )}

                  {/* Trust & Security Footer */}
                  <div
                    style={{
                      marginTop: 18,
                      paddingTop: 14,
                      borderTop: "1px solid var(--line, #e2e8f0)",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 12,
                      color: "var(--muted, #64748b)",
                    }}
                  >
                    <ShieldCheck size={16} style={{ color: "#059669", flexShrink: 0 }} />
                    <span>
                      Genuine payment verification. Subscriptions are activated only after official merchant
                      transaction confirmation.
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
