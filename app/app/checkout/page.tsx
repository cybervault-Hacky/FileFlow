"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Sparkles, ShieldCheck } from "lucide-react";
import QrPaymentModal from "@/components/payments/QrPaymentModal";

export default function CheckoutPage() {
  const [modalOpen, setModalOpen] = useState(true);

  return (
    <div style={{ maxWidth: 640, margin: "40px auto", padding: "0 20px" }}>
      <div style={{ marginBottom: 24 }}>
        <Link
          href="/app"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            fontSize: 14,
            fontWeight: 600,
            color: "var(--muted, #64748b)",
            textDecoration: "none",
          }}
        >
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>
      </div>

      <div
        style={{
          padding: "32px",
          borderRadius: 20,
          border: "1px solid var(--line, #e2e8f0)",
          background: "var(--surface, #ffffff)",
          textAlign: "center",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            width: 48,
            height: 48,
            borderRadius: 14,
            background: "rgba(36, 91, 255, 0.1)",
            color: "var(--blue, #245bff)",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 16,
          }}
        >
          <Sparkles size={24} />
        </span>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: "0 0 8px" }}>FileFlow Checkout</h1>
        <p style={{ fontSize: 15, color: "var(--muted, #64748b)", margin: "0 0 24px", lineHeight: 1.6 }}>
          Complete your subscription upgrade using UPI QR payment with instant transaction verification.
        </p>

        <button
          onClick={() => setModalOpen(true)}
          className="btn btn-blue"
          style={{ padding: "14px 28px", fontSize: 15, fontWeight: 650 }}
        >
          Open Payment Screen
        </button>
      </div>

      <QrPaymentModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={() => {
          window.location.href = "/app/settings";
        }}
      />
    </div>
  );
}
