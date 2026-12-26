"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  FileText,
  HelpCircle,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import type {
  QrPaymentConfig,
  QrPaymentOrder,
  QrPaymentStatus,
  QrAvailability,
} from "@/lib/payments/qr/types";
import { QR_STATUS_LABELS } from "@/lib/payments/qr/types";

interface AdminPaymentsSectionProps {
  currentUserId?: string;
}

export default function AdminPaymentsSection({ currentUserId }: AdminPaymentsSectionProps) {
  // Orders state
  const [orders, setOrders] = useState<QrPaymentOrder[]>([]);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersPage, setOrdersPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  // QR Config state
  const [qrConfig, setQrConfig] = useState<QrPaymentConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configSaving, setConfigSaving] = useState(false);
  const [configMsg, setConfigMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Config Form Edit State
  const [editEnabled, setEditEnabled] = useState(true);
  const [editAvailability, setEditAvailability] = useState<QrAvailability>("active");
  const [editAccountLabel, setEditAccountLabel] = useState("");
  const [editInstructions, setEditInstructions] = useState("");
  const [editTestMode, setEditTestMode] = useState(true);
  const [editTestPrice, setEditTestPrice] = useState(1);

  // QR Upload State
  const [uploadLoading, setUploadLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Action Dialogs State
  const [verifyModalOrder, setVerifyModalOrder] = useState<QrPaymentOrder | null>(null);
  const [verifyNotes, setVerifyNotes] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [rejectModalOrder, setRejectModalOrder] = useState<QrPaymentOrder | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);

  // Load QR Configuration
  const loadConfig = useCallback(async () => {
    setConfigLoading(true);
    try {
      const res = await fetch("/api/admin/payments/config", { credentials: "same-origin" });
      const data = await res.json();
      if (res.ok && data.ok && data.config) {
        setQrConfig(data.config);
        setEditEnabled(data.config.isEnabled);
        setEditAvailability(data.config.availability);
        setEditAccountLabel(data.config.accountDisplayLabel);
        setEditInstructions(data.config.paymentInstructions);
        setEditTestMode(data.config.testModeEnabled);
        setEditTestPrice(data.config.testProPriceInr);
      }
    } catch {
      /* network error */
    } finally {
      setConfigLoading(false);
    }
  }, []);

  // Load Orders
  const loadOrders = useCallback(async (page = ordersPage, status = statusFilter, search = searchQuery) => {
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
      });
      if (status !== "all") params.set("status", status);
      if (search.trim()) params.set("search", search.trim());

      const res = await fetch(`/api/admin/payments/orders?${params.toString()}`, { credentials: "same-origin" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Unable to load transactions.");
      }
      setOrders(data.orders || []);
      setOrdersTotal(data.total || 0);
    } catch (err: any) {
      setOrdersError(err.message || "Failed to load payment transactions.");
    } finally {
      setOrdersLoading(false);
    }
  }, [ordersPage, statusFilter, searchQuery]);

  useEffect(() => {
    void loadConfig();
    void loadOrders(1, statusFilter, searchQuery);
  }, [loadConfig, loadOrders, statusFilter]);

  // Handle Save Config
  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigSaving(true);
    setConfigMsg(null);
    try {
      const res = await fetch("/api/admin/payments/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          isEnabled: editEnabled,
          availability: editAvailability,
          accountDisplayLabel: editAccountLabel,
          paymentInstructions: editInstructions,
          testModeEnabled: editTestMode,
          testProPriceInr: Number(editTestPrice),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to update QR configuration.");
      }
      setQrConfig(data.config);
      setConfigMsg({ type: "success", text: "QR Payment configuration saved successfully." });
    } catch (err: any) {
      setConfigMsg({ type: "error", text: err.message || "Could not save settings." });
    } finally {
      setConfigSaving(false);
    }
  };

  // Handle QR File Upload
  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadLoading(true);
    setConfigMsg(null);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/admin/payments/qr-upload", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to upload QR image.");
      }
      await loadConfig();
      setConfigMsg({ type: "success", text: "New Payment QR code uploaded and active." });
    } catch (err: any) {
      setConfigMsg({ type: "error", text: err.message || "Upload failed." });
    } finally {
      setUploadLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Handle Remove QR
  const handleRemoveQr = async () => {
    if (!confirm("Are you sure you want to remove the payment QR code? Checkout will show the configuration pending message.")) {
      return;
    }
    setUploadLoading(true);
    setConfigMsg(null);
    try {
      const res = await fetch("/api/admin/payments/qr-upload", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to remove QR code.");
      }
      await loadConfig();
      setConfigMsg({ type: "success", text: "Payment QR code removed. Checkout will display configuration pending message." });
    } catch (err: any) {
      setConfigMsg({ type: "error", text: err.message || "Failed to remove QR code." });
    } finally {
      setUploadLoading(false);
    }
  };

  // Handle Verify & Approve
  const handleConfirmVerify = async () => {
    if (!verifyModalOrder) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await fetch("/api/admin/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          orderId: verifyModalOrder.orderId,
          adminNotes: verifyNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Verification failed.");
      }
      setActionSuccessMsg(`Order ${verifyModalOrder.orderId} verified. Pro membership activated!`);
      setVerifyModalOrder(null);
      setVerifyNotes("");
      void loadOrders();
    } catch (err: any) {
      setVerifyError(err.message || "Could not verify transaction.");
    } finally {
      setVerifying(false);
    }
  };

  // Handle Reject
  const handleConfirmReject = async () => {
    if (!rejectModalOrder) return;
    if (!rejectReason.trim()) {
      setRejectError("A clear rejection reason is required.");
      return;
    }
    setRejecting(true);
    setRejectError(null);
    try {
      const res = await fetch("/api/admin/payments/reject", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          orderId: rejectModalOrder.orderId,
          reason: rejectReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Rejection failed.");
      }
      setActionSuccessMsg(`Order ${rejectModalOrder.orderId} rejected.`);
      setRejectModalOrder(null);
      setRejectReason("");
      void loadOrders();
    } catch (err: any) {
      setRejectError(err.message || "Could not reject transaction.");
    } finally {
      setRejecting(false);
    }
  };

  const pendingCount = orders.filter(
    (o) => o.status === "manual_review" || o.status === "submitted" || o.status === "verifying"
  ).length;

  return (
    <div style={{ display: "grid", gap: 24 }}>
      {/* Action Success Toast */}
      {actionSuccessMsg && (
        <div
          style={{
            padding: "12px 18px",
            borderRadius: 12,
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#065f46",
            fontSize: 14,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CheckCircle2 size={18} />
            <span>{actionSuccessMsg}</span>
          </div>
          <button
            onClick={() => setActionSuccessMsg(null)}
            style={{ border: "none", background: "none", color: "#065f46", cursor: "pointer" }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Overview Stat Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
        <div
          style={{
            padding: "18px 20px",
            borderRadius: 16,
            background: "var(--surface)",
            border: "1px solid var(--line)",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--faint)", textTransform: "uppercase" }}>
            Pending Verification
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: pendingCount > 0 ? "#b45309" : "var(--ink)", marginTop: 6 }}>
            {pendingCount}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>
            Transactions requiring manual statement check
          </div>
        </div>

        <div
          style={{
            padding: "18px 20px",
            borderRadius: 16,
            background: "var(--surface)",
            border: "1px solid var(--line)",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--faint)", textTransform: "uppercase" }}>
            QR System Mode
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: qrConfig?.testModeEnabled ? "#b45309" : "#059669", marginTop: 8 }}>
            {qrConfig?.testModeEnabled ? "TEST MODE (₹1)" : "LIVE MODE"}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>
            {qrConfig?.isEnabled ? "Payments Active" : "Payments Disabled"}
          </div>
        </div>

        <div
          style={{
            padding: "18px 20px",
            borderRadius: 16,
            background: "var(--surface)",
            border: "1px solid var(--line)",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--faint)", textTransform: "uppercase" }}>
            Configured QR Image
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: qrConfig?.qrImageUrl ? "#059669" : "#dc2626", marginTop: 10 }}>
            {qrConfig?.qrImageUrl ? "Configured & Ready" : "Missing / Unconfigured"}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>
            {qrConfig?.qrImageUrl ? "Displaying to users" : "Placeholder shown to users"}
          </div>
        </div>
      </div>

      {/* FamPay & Merchant Notice Card */}
      <div
        style={{
          padding: "18px 22px",
          borderRadius: 16,
          background: "#fffbeb",
          border: "1px solid #fde68a",
          color: "#92400e",
          display: "flex",
          gap: 14,
          alignItems: "flex-start",
        }}
      >
        <ShieldAlert size={22} style={{ flexShrink: 0, marginTop: 2, color: "#d97706" }} />
        <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>
          <strong style={{ fontWeight: 700, fontSize: 14, display: "block", marginBottom: 4 }}>
            Official Merchant Integration & FamPay Advisory
          </strong>
          FamPay handles are consumer/teen UPI VPAs and do not provide standard commercial merchant webhook or transaction APIs.
          FileFlow enforces strict verification: transactions stay <strong>Manual Review Required</strong> until you cross-check your official FamPay/bank transaction statement.
          Membership is never automatically activated from user-submitted references alone. For automated webhooks, configure an authorized commercial merchant gateway (e.g. Razorpay, Cashfree).
        </div>
      </div>

      {/* Grid: QR Code Configuration & Management */}
      <div
        style={{
          padding: "24px",
          borderRadius: 20,
          background: "var(--surface)",
          border: "1px solid var(--line)",
        }}
      >
        <h3 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Payment QR Code Configuration</h3>
        <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "0 0 20px" }}>
          Configure the official payment QR code, display instructions, and test pricing. Regular users cannot access or alter these settings.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 300px) 1fr", gap: 28, alignItems: "start" }}>
          {/* QR Image Preview & Upload Card */}
          <div
            style={{
              padding: "20px",
              borderRadius: 16,
              background: "var(--surface-subtle, #f8fafc)",
              border: "1px solid var(--line)",
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--faint)", textTransform: "uppercase", marginBottom: 12 }}>
              Current Payment QR
            </div>

            <div
              style={{
                width: 220,
                height: 220,
                borderRadius: 14,
                background: "#ffffff",
                border: "1px solid var(--line)",
                margin: "0 auto 16px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
                boxShadow: "0 2px 10px rgba(0,0,0,0.04)",
              }}
            >
              {qrConfig?.qrImageUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={qrConfig.qrImageUrl}
                  alt="Configured Payment QR"
                  style={{ width: "100%", height: "100%", objectFit: "contain" }}
                />
              ) : (
                <div style={{ padding: "16px", color: "var(--muted)" }}>
                  <QrCode size={48} style={{ opacity: 0.3, margin: "0 auto 8px" }} />
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>No QR Configured</div>
                  <div style={{ fontSize: 11, marginTop: 4 }}>Upload an image below</div>
                </div>
              )}
            </div>

            <input
              type="file"
              ref={fileInputRef}
              accept="image/png,image/jpeg,image/webp"
              onChange={handleQrUpload}
              style={{ display: "none" }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadLoading}
              className="btn btn-dark"
              style={{
                width: "100%",
                padding: "10px 16px",
                fontSize: 13.5,
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              {uploadLoading ? (
                <>
                  <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />
                  Uploading…
                </>
              ) : (
                <>
                  <Upload size={16} />
                  {qrConfig?.qrImageUrl ? "Replace Payment QR" : "Upload Payment QR"}
                </>
              )}
            </button>

            {qrConfig?.qrImageUrl && (
              <button
                type="button"
                onClick={handleRemoveQr}
                disabled={uploadLoading}
                style={{
                  width: "100%",
                  marginTop: 8,
                  padding: "8px 14px",
                  fontSize: 12.5,
                  fontWeight: 600,
                  borderRadius: 10,
                  border: "1px solid #fecaca",
                  background: "#fef2f2",
                  color: "#b91c1c",
                  cursor: "pointer",
                }}
              >
                Remove QR Code
              </button>
            )}

            <p style={{ fontSize: 11.5, color: "var(--muted)", margin: "8px 0 0" }}>
              Accepts PNG, JPEG, or WebP up to 5 MB.
            </p>
          </div>

          {/* Configuration Form */}
          <form onSubmit={handleSaveConfig} style={{ display: "grid", gap: 16 }}>
            {configMsg && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 600,
                  background: configMsg.type === "success" ? "#ecfdf5" : "#fef2f2",
                  color: configMsg.type === "success" ? "#065f46" : "#991b1b",
                  border: `1px solid ${configMsg.type === "success" ? "#a7f3d0" : "#fecaca"}`,
                }}
              >
                {configMsg.text}
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                  Payments State
                </label>
                <select
                  value={editEnabled ? "enabled" : "disabled"}
                  onChange={(e) => setEditEnabled(e.target.value === "enabled")}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)" }}
                >
                  <option value="enabled">Enabled (Accept payments)</option>
                  <option value="disabled">Disabled (Turn off payments)</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                  Availability Status
                </label>
                <select
                  value={editAvailability}
                  onChange={(e) => setEditAvailability(e.target.value as QrAvailability)}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)" }}
                >
                  <option value="active">Active (Normal checkout)</option>
                  <option value="maintenance">Maintenance mode</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                  Payment Mode
                </label>
                <select
                  value={editTestMode ? "test" : "live"}
                  onChange={(e) => setEditTestMode(e.target.value === "test")}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)" }}
                >
                  <option value="test">Test Mode (₹1 INR Price)</option>
                  <option value="live">Live Mode (Production Pricing)</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                  Temporary Test Price (INR)
                </label>
                <input
                  type="number"
                  min="1"
                  value={editTestPrice}
                  onChange={(e) => setEditTestPrice(Number(e.target.value))}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)" }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                Account Display Label
              </label>
              <input
                type="text"
                value={editAccountLabel}
                onChange={(e) => setEditAccountLabel(e.target.value)}
                placeholder="e.g. FileFlow Subscription"
                style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)" }}
              />
              <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
                Shown above the QR code on the user checkout page.
              </span>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                Payment Instructions
              </label>
              <textarea
                value={editInstructions}
                onChange={(e) => setEditInstructions(e.target.value)}
                rows={3}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--line)",
                  fontFamily: "inherit",
                  fontSize: 13.5,
                }}
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={configSaving}
                className="btn btn-blue"
                style={{ padding: "10px 22px", fontSize: 14, fontWeight: 600 }}
              >
                {configSaving ? "Saving…" : "Save Configuration"}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Orders & Manual Verification Queue */}
      <div
        style={{
          padding: "24px",
          borderRadius: 20,
          background: "var(--surface)",
          border: "1px solid var(--line)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14, marginBottom: 16 }}>
          <div>
            <h3 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Payment Transactions & Verification</h3>
            <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "4px 0 0" }}>
              Verify user payments against official bank/merchant records to activate subscriptions.
            </p>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              onClick={() => void loadOrders()}
              className="btn"
              style={{
                padding: "8px 12px",
                fontSize: 13,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                border: "1px solid var(--line)",
              }}
            >
              <RefreshCw size={14} style={{ animation: ordersLoading ? "spin 1s linear infinite" : undefined }} />
              Refresh
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
          {[
            { id: "all", label: "All Transactions" },
            { id: "manual_review", label: "Pending Review" },
            { id: "successful", label: "Verified" },
            { id: "failed", label: "Failed / Rejected" },
            { id: "expired", label: "Expired" },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setStatusFilter(f.id)}
              className="btn"
              style={{
                padding: "6px 14px",
                fontSize: 13,
                borderRadius: 999,
                border: `1px solid ${statusFilter === f.id ? "var(--blue)" : "var(--line)"}`,
                background: statusFilter === f.id ? "rgba(36,91,255,0.08)" : "transparent",
                color: statusFilter === f.id ? "var(--blue)" : "var(--ink)",
                fontWeight: statusFilter === f.id ? 700 : 500,
              }}
            >
              {f.label}
            </button>
          ))}

          <div style={{ marginLeft: "auto", position: "relative", minWidth: 240 }}>
            <Search size={15} style={{ position: "absolute", left: 10, top: 10, color: "var(--muted)" }} />
            <input
              type="text"
              placeholder="Search Order ID, Email, UTR…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void loadOrders(1, statusFilter, searchQuery);
              }}
              style={{
                width: "100%",
                padding: "8px 12px 8px 32px",
                borderRadius: 10,
                border: "1px solid var(--line)",
                fontSize: 13,
              }}
            />
          </div>
        </div>

        {/* Transactions Table */}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5, minWidth: 780 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--faint)", fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                <th style={{ padding: "10px 12px" }}>Order Reference</th>
                <th style={{ padding: "10px 12px" }}>User</th>
                <th style={{ padding: "10px 12px" }}>Plan & Amount</th>
                <th style={{ padding: "10px 12px" }}>Transaction UTR</th>
                <th style={{ padding: "10px 12px" }}>Status</th>
                <th style={{ padding: "10px 12px" }}>Created</th>
                <th style={{ padding: "10px 12px", textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const isPending = o.status === "manual_review" || o.status === "submitted" || o.status === "verifying";
                const isSelfOrder = o.userId === currentUserId;

                return (
                  <tr key={o.id} style={{ borderTop: "1px solid var(--line)" }}>
                    <td style={{ padding: "12px", fontFamily: "monospace", fontWeight: 650 }}>
                      {o.orderId}
                      <span
                        style={{
                          display: "inline-block",
                          marginLeft: 6,
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: 4,
                          background: o.mode === "test" ? "#fef3c7" : "#ecfdf5",
                          color: o.mode === "test" ? "#92400e" : "#065f46",
                        }}
                      >
                        {o.mode.toUpperCase()}
                      </span>
                    </td>
                    <td style={{ padding: "12px" }}>
                      <div style={{ fontWeight: 600 }}>{o.userEmail || "Signed-in user"}</div>
                      <div style={{ fontSize: 11, color: "var(--muted)", fontFamily: "monospace" }}>{o.userId.slice(0, 8)}…</div>
                    </td>
                    <td style={{ padding: "12px" }}>
                      <div style={{ fontWeight: 600 }}>{o.plan === "pro_yearly" ? "Pro Yearly" : "Pro Monthly"}</div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>
                        ₹{o.amount} {o.currency}
                      </div>
                    </td>
                    <td style={{ padding: "12px" }}>
                      {o.transactionReference ? (
                        <span style={{ fontFamily: "monospace", fontWeight: 700, color: "var(--blue)" }}>
                          {o.transactionReference}
                        </span>
                      ) : (
                        <span style={{ color: "var(--muted)", fontStyle: "italic" }}>Not submitted yet</span>
                      )}
                    </td>
                    <td style={{ padding: "12px" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12,
                          fontWeight: 650,
                          padding: "4px 10px",
                          borderRadius: 999,
                          background:
                            o.status === "successful"
                              ? "#ecfdf5"
                              : o.status === "failed"
                              ? "#fef2f2"
                              : isPending
                              ? "#fffbeb"
                              : "#f1f5f9",
                          color:
                            o.status === "successful"
                              ? "#065f46"
                              : o.status === "failed"
                              ? "#991b1b"
                              : isPending
                              ? "#92400e"
                              : "#475569",
                        }}
                      >
                        {QR_STATUS_LABELS[o.status] || o.status}
                      </span>
                    </td>
                    <td style={{ padding: "12px", color: "var(--muted)", whiteSpace: "nowrap" }}>
                      {new Date(o.createdAt).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td style={{ padding: "12px", textAlign: "right", whiteSpace: "nowrap" }}>
                      {isPending ? (
                        <div style={{ display: "inline-flex", gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => {
                              setVerifyModalOrder(o);
                              setVerifyError(null);
                              setVerifyNotes("");
                            }}
                            disabled={isSelfOrder}
                            title={isSelfOrder ? "You cannot verify your own transaction." : "Verify against bank statement"}
                            className="btn btn-blue"
                            style={{
                              padding: "6px 12px",
                              fontSize: 12,
                              fontWeight: 650,
                              opacity: isSelfOrder ? 0.4 : 1,
                              cursor: isSelfOrder ? "not-allowed" : "pointer",
                            }}
                          >
                            Verify
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectModalOrder(o);
                              setRejectError(null);
                              setRejectReason("");
                            }}
                            className="btn"
                            style={{
                              padding: "6px 12px",
                              fontSize: 12,
                              fontWeight: 600,
                              border: "1px solid #fecaca",
                              color: "#dc2626",
                              background: "#fef2f2",
                            }}
                          >
                            Reject
                          </button>
                        </div>
                      ) : o.status === "successful" ? (
                        <span style={{ fontSize: 12, color: "#059669", fontWeight: 600 }}>
                          Verified ({o.verificationSource || "merchant"})
                        </span>
                      ) : o.status === "failed" ? (
                        <span style={{ fontSize: 12, color: "#dc2626" }} title={o.rejectionReason || undefined}>
                          Rejected
                        </span>
                      ) : (
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {orders.length === 0 && !ordersLoading && (
            <div style={{ textAlign: "center", padding: "40px 16px", color: "var(--muted)" }}>
              <CreditCard size={36} style={{ opacity: 0.3, margin: "0 auto 10px" }} />
              <p style={{ margin: 0, fontSize: 14 }}>No payment orders match the selected filter.</p>
            </div>
          )}

          {ordersLoading && (
            <div style={{ textAlign: "center", padding: "30px", color: "var(--muted)" }}>
              <Loader2 size={24} style={{ animation: "spin 1s linear infinite", margin: "0 auto 8px" }} />
              <p style={{ fontSize: 13 }}>Loading transactions…</p>
            </div>
          )}
        </div>
      </div>

      {/* Verify Confirmation Modal */}
      {verifyModalOrder && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(0,0,0,0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 480,
              background: "var(--surface)",
              borderRadius: 18,
              border: "1px solid var(--line)",
              padding: 24,
            }}
          >
            <h4 style={{ margin: "0 0 10px", fontSize: 18, fontWeight: 700 }}>
              Confirm Payment Verification
            </h4>
            <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "0 0 16px", lineHeight: 1.5 }}>
              Confirm that you have cross-checked your official merchant/bank account statement and verified receipt of the transfer.
            </p>

            <div style={{ padding: "12px 14px", borderRadius: 12, background: "var(--surface-subtle)", fontSize: 13, marginBottom: 16 }}>
              <div><strong>Order ID:</strong> {verifyModalOrder.orderId}</div>
              <div style={{ marginTop: 4 }}><strong>UTR / Reference:</strong> {verifyModalOrder.transactionReference}</div>
              <div style={{ marginTop: 4 }}><strong>Expected Amount:</strong> ₹{verifyModalOrder.amount} {verifyModalOrder.currency}</div>
              <div style={{ marginTop: 4 }}><strong>User:</strong> {verifyModalOrder.userEmail}</div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                Admin Notes (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Verified in FamPay transaction log at 11:42 AM"
                value={verifyNotes}
                onChange={(e) => setVerifyNotes(e.target.value)}
                style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)", fontSize: 13 }}
              />
            </div>

            {verifyError && (
              <p style={{ color: "#dc2626", fontSize: 13, marginBottom: 12 }}>{verifyError}</p>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={() => setVerifyModalOrder(null)}
                disabled={verifying}
                className="btn"
                style={{ padding: "10px 18px", border: "1px solid var(--line)" }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmVerify}
                disabled={verifying}
                className="btn btn-blue"
                style={{ padding: "10px 22px", fontWeight: 650 }}
              >
                {verifying ? "Activating Pro…" : "Verify & Activate Pro"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Confirmation Modal */}
      {rejectModalOrder && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(0,0,0,0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 480,
              background: "var(--surface)",
              borderRadius: 18,
              border: "1px solid var(--line)",
              padding: 24,
            }}
          >
            <h4 style={{ margin: "0 0 10px", fontSize: 18, fontWeight: 700, color: "#991b1b" }}>
              Reject Payment Submission
            </h4>
            <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "0 0 16px", lineHeight: 1.5 }}>
              Rejecting this payment will notify the user with the specified reason and mark the transaction as failed.
            </p>

            <div style={{ padding: "12px 14px", borderRadius: 12, background: "var(--surface-subtle)", fontSize: 13, marginBottom: 16 }}>
              <div><strong>Order ID:</strong> {rejectModalOrder.orderId}</div>
              <div style={{ marginTop: 4 }}><strong>UTR / Reference:</strong> {rejectModalOrder.transactionReference}</div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                Rejection Reason (Required)
              </label>
              <textarea
                rows={3}
                placeholder="e.g. Transaction reference not found in bank records / transfer amount mismatch"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)", fontSize: 13 }}
              />
            </div>

            {rejectError && (
              <p style={{ color: "#dc2626", fontSize: 13, marginBottom: 12 }}>{rejectError}</p>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={() => setRejectModalOrder(null)}
                disabled={rejecting}
                className="btn"
                style={{ padding: "10px 18px", border: "1px solid var(--line)" }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={rejecting || !rejectReason.trim()}
                className="btn"
                style={{
                  padding: "10px 22px",
                  fontWeight: 650,
                  background: "#dc2626",
                  color: "#ffffff",
                  border: "none",
                }}
              >
                {rejecting ? "Rejecting…" : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
