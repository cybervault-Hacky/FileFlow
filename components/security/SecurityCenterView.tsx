"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  ShieldAlert,
  Key,
  Laptop,
  Globe,
  Lock,
  History,
  Users,
  Database,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  XCircle,
  ExternalLink,
  LogOut,
  Trash2,
  RefreshCw,
  Info,
  UserX,
  Check,
  AlertCircle,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatBytes } from "@/lib/tools";
import type {
  SecurityOverview,
  SecurityAuditEvent,
  AccountDataSummary,
  BlockedUserItem,
} from "@/lib/security/types";

export function SecurityCenterView() {
  const [activeTab, setActiveTab] = useState<"overview" | "sessions" | "password" | "activity" | "privacy" | "data" | "deletion">("overview");
  const [overview, setOverview] = useState<SecurityOverview | null>(null);
  const [activityEvents, setActivityEvents] = useState<SecurityAuditEvent[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserItem[]>([]);
  const [accountData, setAccountData] = useState<AccountDataSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Password change state
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

  // Revoke all sessions state
  const [revokeSuccess, setRevokeSuccess] = useState<string | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  // Deletion request state
  const [deleteReason, setDeleteReason] = useState("No longer need service");
  const [deleteFeedback, setDeleteFeedback] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadSecurityData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [ovRes, actRes, blkRes, datRes] = await Promise.all([
        fetch("/api/security/overview", { cache: "no-store" }),
        fetch("/api/security/activity", { cache: "no-store" }),
        fetch("/api/security/blocked", { cache: "no-store" }),
        fetch("/api/security/account-data", { cache: "no-store" }),
      ]);

      if (ovRes.ok) setOverview(await ovRes.json());
      if (actRes.ok) {
        const json = await actRes.json();
        setActivityEvents(json.events ?? []);
      }
      if (blkRes.ok) {
        const json = await blkRes.json();
        setBlockedUsers(json.blockedUsers ?? []);
      }
      if (datRes.ok) {
        const json = await datRes.json();
        setAccountData(json.summary ?? null);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load security overview");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSecurityData();
  }, []);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (newPassword.length < 8) {
      setPwError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New password and confirmation do not match.");
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setPwError("Authentication service is unavailable.");
      return;
    }

    setPwBusy(true);
    try {
      const { error: authErr } = await supabase.auth.updateUser({ password: newPassword });
      if (authErr) {
        setPwError(authErr.message || "Failed to update password.");
        return;
      }

      // Log genuine audit event
      await fetch("/api/security/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "password_change",
          description: "Account password changed successfully via Security Center.",
        }),
      }).catch(() => {});

      setPwSuccess("Password updated successfully. You can use it to sign in on any device.");
      setNewPassword("");
      setConfirmPassword("");
      loadSecurityData();
    } catch (err: any) {
      setPwError(err?.message || "Unexpected error updating password.");
    } finally {
      setPwBusy(false);
    }
  };

  const handleRevokeAllSessions = async () => {
    if (!window.confirm("Are you sure you want to sign out of all active sessions across all devices? You will need to sign back in.")) {
      return;
    }
    setRevokeBusy(true);
    setRevokeSuccess(null);
    try {
      const res = await fetch("/api/security/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke_all" }),
      });
      if (!res.ok) throw new Error("Failed to revoke sessions");
      setRevokeSuccess("All sessions have been globally invalidated. All other devices have been signed out.");
      loadSecurityData();
    } catch (err: any) {
      alert(err?.message || "Failed to revoke sessions.");
    } finally {
      setRevokeBusy(false);
    }
  };

  const handleUnblockUser = async (userId: string, name: string) => {
    if (!window.confirm(`Unblock ${name}? They will be able to search for your public profile again.`)) {
      return;
    }
    try {
      const res = await fetch("/api/security/blocked", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (res.ok) {
        setBlockedUsers((prev) => prev.filter((u) => u.userId !== userId));
        loadSecurityData();
      }
    } catch (err) {
      console.error("Unblock failed", err);
    }
  };

  const handleRequestDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    setDeleteSuccess(null);

    if (deleteConfirmText !== "DELETE") {
      setDeleteError("Please type DELETE in capital letters to confirm.");
      return;
    }

    setDeleteBusy(true);
    try {
      const res = await fetch("/api/security/deletion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request",
          reason: deleteReason,
          feedback: deleteFeedback,
          confirmText: "DELETE",
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.message || "Failed to submit deletion request.");
      }

      setDeleteSuccess(`Account deletion request received. Your account is scheduled for purge on ${new Date(json.scheduledPurgeAt).toLocaleDateString()}. You may cancel this request anytime before then.`);
      setDeleteConfirmText("");
      setDeleteFeedback("");
      loadSecurityData();
    } catch (err: any) {
      setDeleteError(err?.message || "Failed to submit deletion request.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleCancelDeletion = async () => {
    if (!window.confirm("Cancel your scheduled account deletion request? Your account and content will remain active.")) {
      return;
    }
    setDeleteBusy(true);
    try {
      const res = await fetch("/api/security/deletion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      if (!res.ok) throw new Error("Failed to cancel deletion request");
      setDeleteSuccess("Deletion request successfully cancelled. Your account remains active.");
      loadSecurityData();
    } catch (err: any) {
      alert(err?.message || "Failed to cancel deletion request.");
    } finally {
      setDeleteBusy(false);
    }
  };

  if (loading && !overview) {
    return (
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "32px 0" }}>
        <div style={{ height: 32, width: 280, background: "var(--border)", borderRadius: 6, marginBottom: 12, animation: "pulse 1.5s infinite" }} />
        <div style={{ height: 18, width: 440, background: "var(--border)", borderRadius: 6, marginBottom: 32, animation: "pulse 1.5s infinite" }} />
        <div style={{ height: 180, background: "var(--panel)", borderRadius: 14, border: "1px solid var(--border)", marginBottom: 24 }} />
        <div style={{ height: 320, background: "var(--panel)", borderRadius: 14, border: "1px solid var(--border)" }} />
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "48px 0" }}>
        <div className="card" style={{ padding: 32, textAlign: "center" }}>
          <p style={{ color: "var(--danger, #e11d48)", marginBottom: 16 }}>{error || "Could not load security center"}</p>
          <button className="btn btn-secondary" onClick={loadSecurityData}>Retry</button>
        </div>
      </div>
    );
  }

  const { pendingDeletionRequest } = overview;

  return (
    <div className="security-center-page" style={{ maxWidth: 960, margin: "0 auto", padding: "16px 0 64px 0" }}>
      {/* Page Header */}
      <div style={{ marginBottom: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <ShieldCheck size={24} style={{ color: "var(--brand, #10b981)" }} />
          <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0, letterSpacing: "-0.02em" }}>
            Account Security Center
          </h1>
        </div>
        <p style={{ margin: "6px 0 0 0", color: "var(--muted)", fontSize: 14 }}>
          Audit account access, manage active sessions, configure authentication methods, and review data privacy.
        </p>
      </div>

      {/* Pending Deletion Warning Banner */}
      {pendingDeletionRequest && (
        <div
          role="alert"
          style={{
            background: "rgba(245, 158, 11, 0.12)",
            border: "1px solid rgba(245, 158, 11, 0.3)",
            borderRadius: 12,
            padding: "18px 22px",
            marginBottom: 24,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
            <AlertTriangle size={20} color="#f59e0b" style={{ marginTop: 2, flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, color: "var(--ink)", fontSize: 15 }}>
                Account Deletion Scheduled
              </div>
              <p style={{ margin: "3px 0 0 0", fontSize: 13, color: "var(--muted)", lineHeight: 1.4 }}>
                Your account is scheduled for permanent purge on{" "}
                <strong>{new Date(pendingDeletionRequest.scheduledPurgeAt).toLocaleDateString()}</strong>.
                All workflows, credits, and files will be deleted.
              </p>
            </div>
          </div>
          <button
            onClick={handleCancelDeletion}
            disabled={deleteBusy}
            className="btn btn-secondary btn-sm"
            style={{ flexShrink: 0 }}
          >
            Cancel Deletion Request
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div
        className="no-scrollbar"
        style={{
          display: "flex",
          gap: 6,
          borderBottom: "1px solid var(--border)",
          marginBottom: 28,
          overflowX: "auto",
          paddingBottom: 2,
        }}
      >
        {[
          { id: "overview", label: "Overview", icon: ShieldCheck },
          { id: "sessions", label: "Active Sessions", icon: Laptop },
          { id: "password", label: "Password & Recovery", icon: Lock },
          { id: "activity", label: "Security Activity", icon: History },
          { id: "privacy", label: "Privacy & Blocked", icon: Users },
          { id: "data", label: "Account Data", icon: Database },
          { id: "deletion", label: "Account Deletion", icon: Trash2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              style={{
                border: "none",
                background: "transparent",
                borderBottom: isSelected ? "2px solid var(--brand, #10b981)" : "2px solid transparent",
                color: isSelected ? "var(--ink)" : "var(--muted)",
                fontWeight: isSelected ? 650 : 500,
                fontSize: 13.5,
                padding: "10px 14px",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                whiteSpace: "nowrap",
                transition: "all 0.15s ease",
              }}
            >
              <Icon size={16} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          {/* Account Security Cards Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
            <div className="card" style={{ padding: 20, borderRadius: 12, background: "var(--panel)", border: "1px solid var(--border)" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", marginBottom: 6 }}>
                Primary Email
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", wordBreak: "break-all" }}>
                {overview.email}
              </div>
              <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                {overview.emailConfirmed ? (
                  <span style={{ color: "var(--brand, #10b981)", display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
                    <CheckCircle2 size={14} /> Verified email
                  </span>
                ) : (
                  <span style={{ color: "var(--danger, #e11d48)", display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
                    <XCircle size={14} /> Verification pending
                  </span>
                )}
              </div>
            </div>

            <div className="card" style={{ padding: 20, borderRadius: 12, background: "var(--panel)", border: "1px solid var(--border)" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", marginBottom: 6 }}>
                Authentication
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
                {overview.providers.filter((p) => p.connected).length} Provider{overview.providers.filter((p) => p.connected).length === 1 ? "" : "s"} Connected
              </div>
              <div style={{ marginTop: 10, fontSize: 12.5, color: "var(--muted)" }}>
                {overview.hasPassword ? "Password configured" : "OAuth exclusive login"}
              </div>
            </div>

            <div className="card" style={{ padding: 20, borderRadius: 12, background: "var(--panel)", border: "1px solid var(--border)" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", marginBottom: 6 }}>
                Security Notifications
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "var(--brand, #10b981)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={16} /> Enforced Active
              </div>
              <div style={{ marginTop: 10, fontSize: 12, color: "var(--muted)" }}>
                Security alerts cannot be disabled
              </div>
            </div>
          </div>

          {/* Genuine Security Recommendations (No fake score) */}
          <div className="card" style={{ padding: "24px 26px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 4px 0" }}>Security Recommendations</h2>
            <p style={{ margin: "0 0 18px 0", fontSize: 13, color: "var(--muted)" }}>
              Evaluated directly against your current account authentication settings.
            </p>

            {overview.recommendations.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {overview.recommendations.map((rec) => (
                  <div
                    key={rec.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "14px 18px",
                      borderRadius: 10,
                      background: "var(--subtle)",
                      border: "1px solid var(--border)",
                      flexWrap: "wrap",
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontWeight: 650, fontSize: 14 }}>{rec.title}</span>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: "1px 6px",
                            borderRadius: 4,
                            background: rec.severity === "high" ? "rgba(225, 29, 72, 0.12)" : "rgba(245, 158, 11, 0.12)",
                            color: rec.severity === "high" ? "var(--danger, #e11d48)" : "#f59e0b",
                            textTransform: "uppercase",
                          }}
                        >
                          {rec.severity}
                        </span>
                      </div>
                      <p style={{ margin: "4px 0 0 0", fontSize: 12.5, color: "var(--muted)", maxWidth: 560 }}>
                        {rec.description}
                      </p>
                    </div>

                    {rec.actionUrl && (
                      <Link
                        href={rec.actionUrl}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4, textDecoration: "none" }}
                      >
                        {rec.actionLabel ?? "Take Action"}
                        <ArrowRight size={12} />
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--brand, #10b981)", fontSize: 13.5, padding: "12px 14px", background: "rgba(16, 185, 129, 0.1)", borderRadius: 8 }}>
                <CheckCircle2 size={18} />
                <span>All standard security settings are in good standing!</span>
              </div>
            )}
          </div>

          {/* Authentication Providers List */}
          <div className="card" style={{ padding: "24px 26px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 16px 0" }}>Configured Providers</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {overview.providers.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "12px 16px",
                    borderRadius: 8,
                    background: "var(--subtle)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Key size={16} color="var(--muted)" />
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{p.name}</span>
                    {p.isPrimary && (
                      <span style={{ fontSize: 11, padding: "1px 6px", borderRadius: 4, background: "var(--border)", color: "var(--muted)" }}>
                        Primary
                      </span>
                    )}
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: p.connected ? "var(--brand, #10b981)" : "var(--muted)",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    {p.connected ? <Check size={14} /> : null}
                    {p.connected ? "Connected" : "Not connected"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ACTIVE SESSIONS */}
      {activeTab === "sessions" && (
        <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 4px 0" }}>Session Management</h2>
          <p style={{ margin: "0 0 20px 0", fontSize: 13, color: "var(--muted)" }}>
            Review your current browser session and revoke active authorization tokens across devices.
          </p>

          {/* Current Session Card */}
          <div style={{ padding: "16px 18px", borderRadius: 10, background: "var(--subtle)", border: "1px solid var(--border)", marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Laptop size={18} color="var(--brand, #10b981)" />
                <span style={{ fontSize: 14, fontWeight: 650 }}>Current Web Browser Session</span>
              </div>
              <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 10, background: "rgba(16, 185, 129, 0.15)", color: "var(--brand, #10b981)", fontWeight: 700 }}>
                Active Now
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)" }}>
              Authenticated via secure token storage in your current browser.
            </p>
          </div>

          {/* Architecture Note */}
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "14px 16px", borderRadius: 8, background: "var(--bg-soft)", border: "1px solid var(--border)", marginBottom: 24 }}>
            <Info size={18} color="var(--muted)" style={{ marginTop: 2, flexShrink: 0 }} />
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5 }}>
              {overview.sessionSupport.note}
            </p>
          </div>

          {revokeSuccess && (
            <div style={{ padding: "12px 14px", borderRadius: 8, background: "rgba(16, 185, 129, 0.12)", color: "var(--brand, #10b981)", fontSize: 13, marginBottom: 16 }}>
              {revokeSuccess}
            </div>
          )}

          {/* Global Revocation Button */}
          <div>
            <button
              onClick={handleRevokeAllSessions}
              disabled={revokeBusy}
              className="btn btn-secondary"
              style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}
            >
              <LogOut size={15} />
              {revokeBusy ? "Revoking Sessions…" : "Sign Out of All Sessions"}
            </button>
            <p style={{ margin: "8px 0 0 0", fontSize: 12, color: "var(--muted)" }}>
              Invalidates all authentication tokens issued to your account.
            </p>
          </div>
        </div>
      )}

      {/* TAB 3: PASSWORD & RECOVERY */}
      {activeTab === "password" && (
        <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 4px 0" }}>Change Account Password</h2>
          <p style={{ margin: "0 0 20px 0", fontSize: 13, color: "var(--muted)" }}>
            Update your account password. Reusable across all devices.
          </p>

          <form onSubmit={handlePasswordChange} style={{ maxWidth: 440, display: "flex", flexDirection: "column", gap: 14 }}>
            {pwSuccess && (
              <div style={{ padding: "10px 14px", borderRadius: 8, background: "rgba(16, 185, 129, 0.12)", color: "var(--brand, #10b981)", fontSize: 13 }}>
                {pwSuccess}
              </div>
            )}
            {pwError && (
              <div style={{ padding: "10px 14px", borderRadius: 8, background: "rgba(225, 29, 72, 0.12)", color: "var(--danger, #e11d48)", fontSize: 13 }}>
                {pwError}
              </div>
            )}

            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                New Password
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                required
                style={{
                  width: "100%",
                  padding: "9px 12px",
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "var(--subtle)",
                  fontSize: 14,
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                Confirm New Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
                required
                style={{
                  width: "100%",
                  padding: "9px 12px",
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "var(--subtle)",
                  fontSize: 14,
                }}
              />
            </div>

            <button
              type="submit"
              disabled={pwBusy}
              className="btn btn-primary btn-sm"
              style={{ marginTop: 6, alignSelf: "flex-start", fontSize: 13 }}
            >
              {pwBusy ? "Updating Password…" : "Update Password"}
            </button>
          </form>

          <div style={{ borderTop: "1px solid var(--border)", marginTop: 28, paddingTop: 18 }}>
            <h3 style={{ fontSize: 14, fontWeight: 650, margin: "0 0 6px 0" }}>Forgot or Locked Out?</h3>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 10px 0" }}>
              If you don&apos;t know your current password, you can request an email reset link.
            </p>
            <Link
              href="/forgot-password"
              className="btn btn-secondary btn-sm"
              style={{ fontSize: 12.5, textDecoration: "none" }}
            >
              Go to Password Recovery
            </Link>
          </div>
        </div>
      )}

      {/* TAB 4: SECURITY ACTIVITY */}
      {activeTab === "activity" && (
        <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 4px 0" }}>Security Event Audit</h2>
          <p style={{ margin: "0 0 20px 0", fontSize: 13, color: "var(--muted)" }}>
            Chronological record of sensitive account operations (password changes, session revocations, deletion requests).
          </p>

          {activityEvents.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {activityEvents.map((evt) => (
                <div
                  key={evt.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "12px 16px",
                    borderRadius: 8,
                    background: "var(--subtle)",
                    border: "1px solid var(--border)",
                    flexWrap: "wrap",
                    gap: 12,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <ShieldCheck size={16} color="var(--brand, #10b981)" />
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>{evt.description}</div>
                      <div style={{ fontSize: 11.5, color: "var(--muted)" }}>Type: {evt.eventType}</div>
                    </div>
                  </div>
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>
                    {new Date(evt.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 13, color: "var(--muted)", fontStyle: "italic", padding: "16px 0" }}>
              No critical security events recorded yet.
            </div>
          )}
        </div>
      )}

      {/* TAB 5: PRIVACY & BLOCKED */}
      {activeTab === "privacy" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          {/* Privacy Controls Overview */}
          <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 4px 0" }}>Profile &amp; Social Privacy</h2>
            <p style={{ margin: "0 0 16px 0", fontSize: 13, color: "var(--muted)" }}>
              Configure your public creator discovery, bio visibility, and presence status.
            </p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Link href="/app/settings#profile" className="btn btn-secondary btn-sm" style={{ textDecoration: "none", fontSize: 12.5 }}>
                Edit Profile &amp; Bio Privacy
              </Link>
              <Link href="/app/settings#notifications" className="btn btn-secondary btn-sm" style={{ textDecoration: "none", fontSize: 12.5 }}>
                Notification Preferences
              </Link>
            </div>
          </div>

          {/* Blocked Users Section */}
          <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 4px 0" }}>Blocked Users</h2>
            <p style={{ margin: "0 0 18px 0", fontSize: 13, color: "var(--muted)" }}>
              Blocked users cannot message you, send friend requests, or see your activity in community feeds.
            </p>

            {blockedUsers.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {blockedUsers.map((user) => (
                  <div
                    key={user.userId}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "12px 16px",
                      borderRadius: 8,
                      background: "var(--subtle)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <UserX size={16} color="var(--danger, #e11d48)" />
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>{user.displayName}</div>
                        {user.username && <div style={{ fontSize: 12, color: "var(--muted)" }}>@{user.username}</div>}
                      </div>
                    </div>
                    <button
                      onClick={() => handleUnblockUser(user.userId, user.displayName)}
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: 12 }}
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 13, color: "var(--muted)", fontStyle: "italic" }}>
                You have not blocked any users.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: ACCOUNT DATA OVERVIEW */}
      {activeTab === "data" && (
        <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--border)" }}>
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 4px 0" }}>Stored Account Data Overview</h2>
          <p style={{ margin: "0 0 20px 0", fontSize: 13, color: "var(--muted)" }}>
            FileFlow practices strict data minimization. Review exactly what metadata is stored on your behalf.
          </p>

          {/* Privacy Guarantee Callout */}
          <div
            style={{
              padding: "16px 20px",
              borderRadius: 10,
              background: "rgba(16, 185, 129, 0.08)",
              border: "1px solid rgba(16, 185, 129, 0.25)",
              marginBottom: 24,
              display: "flex",
              alignItems: "flex-start",
              gap: 12,
            }}
          >
            <ShieldCheck size={20} color="var(--brand, #10b981)" style={{ marginTop: 2, flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)", marginBottom: 2 }}>
                0 B Local File Processing Footprint
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5 }}>
                Conversions, compressions, and edits run 100% in your browser. Files are never uploaded, stored, or analyzed on FileFlow servers.
              </p>
            </div>
          </div>

          {accountData ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <div style={{ padding: "14px 16px", borderRadius: 8, background: "var(--subtle)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Local Operations</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{accountData.processing.totalOperations}</div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                  {formatBytes(accountData.processing.localBytesTransformed)} transformed locally
                </div>
              </div>

              <div style={{ padding: "14px 16px", borderRadius: 8, background: "var(--subtle)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Active Cloud Shares</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{accountData.sharing.activeSharesCount}</div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                  {formatBytes(accountData.processing.cloudStorageBytes)} cloud storage
                </div>
              </div>

              <div style={{ padding: "14px 16px", borderRadius: 8, background: "var(--subtle)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Workspace Items</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                  {accountData.workspace.pinnedToolsCount + accountData.workspace.customSectionsCount}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                  {accountData.workspace.pinnedToolsCount} pinned, {accountData.workspace.customSectionsCount} sections
                </div>
              </div>

              <div style={{ padding: "14px 16px", borderRadius: 8, background: "var(--subtle)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Community Contributions</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                  {accountData.community.publishedWorkflowsCount + accountData.community.collectionsCount}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                  {accountData.community.collectionsCount} collections, {accountData.community.bookmarksCount} bookmarks
                </div>
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 13, color: "var(--muted)" }}>Loading data overview…</div>
          )}
        </div>
      )}

      {/* TAB 7: ACCOUNT DELETION */}
      {activeTab === "deletion" && (
        <div className="card" style={{ padding: "24px 28px", borderRadius: 14, background: "var(--panel)", border: "1px solid var(--danger, #e11d48)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <AlertTriangle size={20} color="var(--danger, #e11d48)" />
            <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: "var(--danger, #e11d48)" }}>
              Danger Zone: Account Deletion
            </h2>
          </div>
          <p style={{ margin: "0 0 20px 0", fontSize: 13.5, color: "var(--muted)", lineHeight: 1.5 }}>
            Account deletion permanently removes your account, personal workspace, bookmarks, and credits.
            Once processed, this action cannot be reversed.
          </p>

          {deleteSuccess && (
            <div style={{ padding: "12px 16px", borderRadius: 8, background: "rgba(16, 185, 129, 0.12)", color: "var(--brand, #10b981)", fontSize: 13, marginBottom: 18 }}>
              {deleteSuccess}
            </div>
          )}

          {deleteError && (
            <div style={{ padding: "12px 16px", borderRadius: 8, background: "rgba(225, 29, 72, 0.12)", color: "var(--danger, #e11d48)", fontSize: 13, marginBottom: 18 }}>
              {deleteError}
            </div>
          )}

          {pendingDeletionRequest ? (
            <div style={{ padding: "16px 20px", borderRadius: 10, background: "rgba(245, 158, 11, 0.1)", border: "1px solid rgba(245, 158, 11, 0.25)" }}>
              <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 4 }}>
                Account deletion is currently scheduled
              </div>
              <p style={{ margin: "0 0 14px 0", fontSize: 13, color: "var(--muted)" }}>
                Scheduled purge date: <strong>{new Date(pendingDeletionRequest.scheduledPurgeAt).toLocaleString()}</strong>.
                You have a 14-day recovery window during which you can cancel at any time.
              </p>
              <button
                onClick={handleCancelDeletion}
                disabled={deleteBusy}
                className="btn btn-secondary btn-sm"
              >
                {deleteBusy ? "Cancelling…" : "Cancel Account Deletion"}
              </button>
            </div>
          ) : (
            <form onSubmit={handleRequestDeletion} style={{ maxWidth: 480, display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Reason for leaving
                </label>
                <select
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--border)",
                    background: "var(--subtle)",
                    fontSize: 13.5,
                  }}
                >
                  <option value="No longer need service">No longer need file utilities</option>
                  <option value="Privacy concerns">Privacy concerns</option>
                  <option value="Switching to alternative">Switching to an alternative product</option>
                  <option value="Too many technical issues">Encountered technical issues</option>
                  <option value="Other">Other reason</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Optional feedback
                </label>
                <textarea
                  value={deleteFeedback}
                  onChange={(e) => setDeleteFeedback(e.target.value)}
                  placeholder="How can we improve FileFlow?"
                  rows={3}
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--border)",
                    background: "var(--subtle)",
                    fontSize: 13.5,
                    resize: "vertical",
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6, color: "var(--danger, #e11d48)" }}>
                  Type DELETE to confirm
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  required
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--danger, #e11d48)",
                    background: "var(--subtle)",
                    fontSize: 14,
                    fontWeight: 650,
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={deleteBusy || deleteConfirmText !== "DELETE"}
                className="btn btn-danger btn-sm"
                style={{
                  alignSelf: "flex-start",
                  background: "var(--danger, #e11d48)",
                  color: "#fff",
                  border: "none",
                  padding: "9px 16px",
                  borderRadius: 8,
                  fontWeight: 650,
                  fontSize: 13,
                  cursor: deleteConfirmText === "DELETE" ? "pointer" : "not-allowed",
                  opacity: deleteConfirmText === "DELETE" ? 1 : 0.6,
                }}
              >
                {deleteBusy ? "Submitting Request…" : "Request Account Deletion"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
