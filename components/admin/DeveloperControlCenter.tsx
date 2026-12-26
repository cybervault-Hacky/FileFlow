"use client";
/**
 * Developer Control Center UI (Developer account only).
 *
 * Every datum comes from /api/admin/* which re-verifies the
 * server-resolved Developer entitlement on each request. This
 * component never decides access by itself: a 403 renders the
 * denied screen and no privileged data is ever shown. Conversely,
 * this file contains no privileged credentials and performs no
 * authorization logic beyond reacting to server answers.
 */
import { motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  Ban,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Crown,
  Gift,
  Loader2,
  Lock,
  PhoneOff,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldOff,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import AdminPaymentsSection from "./AdminPaymentsSection";
import { MEMBERSHIP_TIERS, type IdentityTier } from "@/lib/membership/tiers";
import {
  ActivityChart,
  BarSeries,
  ChartCard,
  ChartEmpty,
  ChartSkeleton,
  DeltaChip,
  Donut,
  ToolBreakdown as ToolBars,
} from "@/components/admin/charts";
import { ANALYTICS_DAY_OPTIONS, type AnalyticsDays } from "@/lib/admin/validate";

// ------------------------------------------------------------------ types
interface PlatformStats {
  total_users: number;
  verified_users: number;
  unverified_users: number;
  active_users_30d: number;
  new_today: number;
  new_this_week: number;
  new_this_month: number;
}
interface MembershipStats {
  free: number;
  pro: number;
  team: number;
  developer: number;
  paid_pro: number;
  paid_team: number;
  manual_pro: number;
  manual_team: number;
  suspended: number;
  banned: number;
}
interface ActivityStats {
  total_operations: number;
  operations_today: number;
  operations_this_month: number;
  total_file_history: number;
  credits_consumed: number;
  referral_rewards_distributed: number;
  completed_referrals: number;
}
interface SeriesPoint {
  date: string;
  count: number;
}
interface ToolCount {
  tool_type: string;
  count: number;
}
interface OverviewData {
  generated_at: string;
  platform: PlatformStats;
  membership: MembershipStats;
  activity: ActivityStats;
  registrations_30d: SeriesPoint[];
  operations_30d: SeriesPoint[];
  top_tools: ToolCount[];
}
interface AnalyticsWindowTotals {
  operations: number;
  registrations: number;
  credits_consumed: number;
  referral_rewards: number;
}
interface AnalyticsData {
  generated_at: string;
  days: number;
  operations: SeriesPoint[];
  registrations: SeriesPoint[];
  credits_consumed_series: SeriesPoint[];
  referral_rewards_series: SeriesPoint[];
  totals: AnalyticsWindowTotals;
  previous: AnalyticsWindowTotals;
  tool_categories: { image: number; pdf: number; other: number };
  top_tools: ToolCount[];
}
interface RestrictionInfo {
  id: string;
  kind: string;
  reason: string;
  expiresAt?: string | null;
  expires_at?: string | null;
  createdAt?: string;
  created_at?: string;
}
interface UserRow {
  id: string;
  email: string;
  username: string | null;
  display_name: string | null;
  created_at: string;
  email_verified: boolean;
  tier: IdentityTier;
  tier_source: string;
  restriction: RestrictionInfo | null;
  last_activity_at: string | null;
  operations_count: number;
  bonus_balance: number;
}
interface ListEnvelope<T> {
  rows: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
interface GrantRow {
  id: string;
  user_id: string;
  tier: string;
  grant_state: string;
  expires_at: string | null;
  reason: string | null;
  granted_by: string;
  created_at: string;
  revoked_at: string | null;
  revoke_reason: string | null;
  email: string;
  username: string | null;
  display_name: string | null;
}
interface RestrictionRow {
  id: string;
  user_id: string;
  kind: string;
  reason: string;
  expires_at: string | null;
  created_at: string;
  lifted_at?: string | null;
  email?: string;
  username?: string | null;
  display_name?: string | null;
  tier?: string;
}
interface RestrictionsData extends ListEnvelope<RestrictionRow> {
  recent: RestrictionRow[];
}
interface AuditRow {
  id: string;
  actorId: string;
  actorEmail: string;
  targetUserId: string | null;
  targetEmail: string | null;
  action: string;
  previousState: Record<string, unknown>;
  newState: Record<string, unknown>;
  reason: string | null;
  createdAt: string;
}
interface UserDetail {
  id: string;
  email: string;
  username: string | null;
  display_name: string | null;
  referral_code: string | null;
  created_at: string;
  email_verified: boolean;
  email_confirmed_at: string | null;
  last_sign_in_at: string | null;
  tier: IdentityTier;
  tier_source: string;
  is_developer: boolean;
  entitlement: {
    plan: string;
    status: string;
    mode: string | null;
    current_period_end: string | null;
  } | null;
  manual_grant: {
    id: string;
    tier: string;
    expires_at: string | null;
    reason: string | null;
    created_at: string;
    effective: boolean;
  } | null;
  restriction: RestrictionInfo | null;
  credits: {
    daily_granted: number;
    daily_remaining: number;
    bonus_balance: number;
  } | null;
  usage: {
    total_operations: number;
    operations_30d: number;
    credits_consumed: number;
    last_activity_at: string | null;
    file_history_count: number;
    top_tools: ToolCount[];
  };
  referrals: {
    invited_count: number;
    completed_count: number;
    pending_count: number;
    total_earned: number;
  };
  grants_history: Array<Record<string, string | null>>;
  restrictions_history: Array<Record<string, string | null>>;
  audit_history: Array<{
    id: string;
    action: string;
    actor_email: string;
    reason: string | null;
    created_at: string;
    previous_state: Record<string, unknown>;
    new_state: Record<string, unknown>;
  }>;
}

type TabId = "overview" | "users" | "memberships" | "moderation" | "analytics" | "audit" | "payments";

const TABS: Array<{ id: TabId; label: string; icon: typeof Activity }> = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "users", label: "Users", icon: Users },
  { id: "memberships", label: "Memberships", icon: Crown },
  { id: "moderation", label: "Moderation", icon: ShieldOff },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "audit", label: "Audit Logs", icon: Lock },
  { id: "payments", label: "Payments", icon: CreditCard },
];

// ------------------------------------------------------------------ helpers
async function adminApi<T>(path: string, init?: RequestInit): Promise<{ status: number; data: T | null; message?: string; code?: string }> {
  try {
    const res = await fetch(path, { credentials: "same-origin", ...init });
    const data = (await res.json().catch(() => null)) as T & { message?: string; code?: string };
    return { status: res.status, data: (data ?? null) as T | null, message: data?.message, code: data?.code };
  } catch {
    return { status: 0, data: null, message: "Network error — please try again." };
  }
}

function fmtNum(n: number | undefined | null): string {
  return (n ?? 0).toLocaleString();
}
function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
function shortDate(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

const cardStyle: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 24,
  padding: 24,
};
const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "11px 14px",
  borderRadius: 13,
  border: "1px solid var(--line-2)",
  background: "var(--surface)",
  fontSize: 14,
  color: "var(--ink)",
  outline: "none",
};
const selectStyle: React.CSSProperties = { ...inputStyle, width: "auto", minWidth: 150, cursor: "pointer" };

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p style={{ fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase", color: "var(--faint)", fontWeight: 700, margin: "0 0 14px" }}>
      {children}
    </p>
  );
}

function StatCard({ label, value, sub, accent }: { label: string; value: string; sub?: ReactNode; accent?: string }) {
  return (
    <div style={{ ...cardStyle, padding: 20 }}>
      <p style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600, margin: "0 0 6px" }}>{label}</p>
      <p className="font-display" style={{ fontSize: 30, fontWeight: 700, letterSpacing: "-0.02em", margin: 0, color: accent ?? "var(--ink)" }}>
        {value}
      </p>
      {sub ? <div style={{ fontSize: 12.5, color: "var(--faint)", margin: "4px 0 0", lineHeight: 1.55 }}>{sub}</div> : null}
    </div>
  );
}

function TierPill({ tier, source }: { tier: string; source?: string }) {
  const theme = tier === "pro" || tier === "team" || tier === "developer" ? MEMBERSHIP_TIERS[tier] : null;
  const label = tier === "free" ? "Free" : theme?.label ?? tier;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
      <span
        style={{
          padding: "3px 10px",
          borderRadius: 999,
          fontSize: 11.5,
          fontWeight: 700,
          color: theme ? theme.badgeForeground : "var(--ink-2)",
          background: theme ? theme.badgeBackground : "var(--blue-soft)",
          border: theme ? undefined : "1px solid var(--line)",
        }}
      >
        {label}
      </span>
      {source === "manual_grant" ? (
        <span style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600 }}>manual</span>
      ) : source === "paid" ? (
        <span style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600 }}>paid</span>
      ) : null}
    </span>
  );
}

function RestrictionPill({ restriction }: { restriction: RestrictionInfo | null | undefined }) {
  if (!restriction) return <span style={{ fontSize: 12.5, color: "var(--muted)" }}>Active</span>;
  const banned = restriction.kind === "banned";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "3px 10px",
        borderRadius: 999,
        fontSize: 11.5,
        fontWeight: 700,
        whiteSpace: "nowrap",
        color: banned ? "#b91c1c" : "#92400e",
        background: banned ? "#fef2f2" : "#fffbeb",
        border: `1px solid ${banned ? "#fecaca" : "#fde68a"}`,
      }}
    >
      {banned ? <Ban size={12} /> : <PhoneOff size={12} />}
      {banned ? "Banned" : "Suspended"}
    </span>
  );
}

function Pager({ page, totalPages, total, onPage }: { page: number; totalPages: number; total: number; onPage: (p: number) => void }) {
  if (total === 0) return null;
  const btn: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: "8px 14px",
    borderRadius: 999,
    border: "1px solid var(--line-2)",
    background: "var(--surface)",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    color: "var(--ink-2)",
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, justifyContent: "flex-end", marginTop: 16 }}>
      <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
        Page {page} of {Math.max(1, totalPages)} · {fmtNum(total)} total
      </span>
      <button style={{ ...btn, opacity: page <= 1 ? 0.45 : 1 }} disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft size={15} /> Prev
      </button>
      <button style={{ ...btn, opacity: page >= totalPages ? 0.45 : 1 }} disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        Next <ChevronRight size={15} />
      </button>
    </div>
  );
}

function TabErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div style={{ ...cardStyle, textAlign: "center", padding: "38px 28px" }}>
      <p role="alert" style={{ fontSize: 15, fontWeight: 700, color: "#b91c1c", margin: "0 0 8px" }}>
        {message}
      </p>
      <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.65, margin: "0 auto 20px", maxWidth: 440 }}>
        This data only comes from the live database, so nothing is shown in its place.
        Check your connection and try again.
      </p>
      <button onClick={onRetry} className="btn btn-dark" style={{ padding: "11px 24px", fontSize: 14 }}>
        Retry
      </button>
    </div>
  );
}

function ConfirmButton({
  label,
  confirmLabel,
  armed,
  onArm,
  onConfirm,
  disabled,
  danger,
}: {
  label: string;
  confirmLabel: string;
  armed: boolean;
  onArm: () => void;
  onConfirm: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      disabled={disabled}
      onClick={() => (armed ? onConfirm() : onArm())}
      className={danger && armed ? undefined : danger ? "btn btn-ghost" : "btn btn-dark"}
      style={{
        padding: "10px 18px",
        fontSize: 13.5,
        borderRadius: 999,
        opacity: disabled ? 0.5 : 1,
        cursor: disabled ? "not-allowed" : armed ? "pointer" : undefined,
        ...(danger && armed
          ? { background: "#dc2626", color: "#fff", border: "1px solid #dc2626", fontWeight: 700 }
          : {}),
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

const AUDIT_LABELS: Record<string, string> = {
  membership_grant: "Membership granted",
  membership_revoke: "Membership revoked",
  account_suspend: "Account suspended",
  account_ban: "Account banned",
  account_unsuspend: "Suspension lifted",
  account_unban: "Ban lifted",
};

function describeAudit(action: string, prev: Record<string, unknown>, next: Record<string, unknown>): string {
  const str = (v: unknown) => (typeof v === "string" && v ? v : "—");
  if (action === "membership_grant" || action === "membership_revoke") {
    return `${str(prev.tier)} → ${str(next.tier)}`;
  }
  if (action === "account_suspend" || action === "account_ban") {
    return str(next.kind);
  }
  if (action === "account_unsuspend" || action === "account_unban") {
    const r = (prev.restriction ?? {}) as Record<string, unknown>;
    return `${str(r.kind)} lifted`;
  }
  return action;
}

// ------------------------------------------------------------------ main
export default function DeveloperControlCenter() {
  const { user } = useAuth();
  const [tab, setTab] = useState<TabId>("overview");
  const [denied, setDenied] = useState<boolean | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [grantsError, setGrantsError] = useState<string | null>(null);
  const [restrictionsError, setRestrictionsError] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [stats, setStats] = useState<OverviewData | null>(null);
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState<AnalyticsDays>(30);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // users tab
  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState("all");
  const [verifiedFilter, setVerifiedFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortFilter, setSortFilter] = useState("newest");
  const [usersData, setUsersData] = useState<ListEnvelope<UserRow> | null>(null);
  const [usersPage, setUsersPage] = useState(1);

  // memberships / moderation / audit
  const [grantsData, setGrantsData] = useState<ListEnvelope<GrantRow> | null>(null);
  const [grantsPage, setGrantsPage] = useState(1);
  const [restrictionsData, setRestrictionsData] = useState<RestrictionsData | null>(null);
  const [auditData, setAuditData] = useState<ListEnvelope<AuditRow> | null>(null);
  const [auditPage, setAuditPage] = useState(1);
  const [auditAction, setAuditAction] = useState("all");

  // detail drawer
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [armKey, setArmKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [grantTier, setGrantTier] = useState("pro");
  const [grantDuration, setGrantDuration] = useState("none");
  const [grantDate, setGrantDate] = useState("");
  const [grantReason, setGrantReason] = useState("");
  const [revokeReason, setRevokeReason] = useState("");
  const [restrictKind, setRestrictKind] = useState("suspended");
  const [restrictDate, setRestrictDate] = useState("");
  const [restrictReason, setRestrictReason] = useState("");
  const [liftReason, setLiftReason] = useState("");

  const searchTimer = useRef<number | undefined>(undefined);

  const loadOverview = useCallback(async () => {
    const res = await adminApi<OverviewData>("/api/admin/overview");
    if (res.status === 403) {
      setDenied(true);
      return false;
    }
    if (res.status === 200 && res.data) {
      setDenied(false);
      setLoadFailed(false);
      setStats(res.data);
      return true;
    }
    // Honest failure: clear the spinner into an unavailable state with
    // retry — never fabricate statistics or pretend success.
    setDenied(false);
    setLoadFailed(true);
    setBanner({ kind: "error", text: res.message ?? "Could not load platform statistics. Please retry." });
    return false;
  }, []);

  const loadAnalytics = useCallback(async (days: AnalyticsDays) => {
    setAnalyticsLoading(true);
    const res = await adminApi<AnalyticsData>(`/api/admin/analytics?days=${days}`);
    if (res.status === 200 && res.data) {
      setAnalyticsData(res.data);
      setAnalyticsError(null);
    } else if (res.status === 403) setDenied(true);
    else setAnalyticsError(res.message ?? "Analytics are unavailable right now. Please retry.");
    setAnalyticsLoading(false);
  }, []);

  const loadUsers = useCallback(
    async (page: number) => {
      const qs = new URLSearchParams({
        search,
        tier: tierFilter,
        verified: verifiedFilter,
        restriction: statusFilter,
        sort: sortFilter,
        page: String(page),
        pageSize: "20",
      });
      const res = await adminApi<ListEnvelope<UserRow>>(`/api/admin/users?${qs.toString()}`);
      if (res.status === 200 && res.data) {
        setUsersData(res.data);
        setUsersError(null);
      } else if (res.status === 403) setDenied(true);
      else setUsersError(res.message ?? "Could not load users. Please retry.");
    },
    [search, tierFilter, verifiedFilter, statusFilter, sortFilter]
  );

  const loadGrants = useCallback(async (page: number) => {
    const res = await adminApi<ListEnvelope<GrantRow>>(`/api/admin/memberships?page=${page}&pageSize=20`);
    if (res.status === 200 && res.data) {
      setGrantsData(res.data);
      setGrantsError(null);
    } else if (res.status === 403) setDenied(true);
    else setGrantsError(res.message ?? "Could not load memberships. Please retry.");
  }, []);

  const loadRestrictions = useCallback(async () => {
    const res = await adminApi<RestrictionsData>("/api/admin/moderation?page=1&pageSize=20");
    if (res.status === 200 && res.data) {
      setRestrictionsData(res.data);
      setRestrictionsError(null);
    } else if (res.status === 403) setDenied(true);
    else setRestrictionsError(res.message ?? "Could not load moderation data. Please retry.");
  }, []);

  const loadAudit = useCallback(async (page: number, action: string) => {
    const qs = new URLSearchParams({ page: String(page), pageSize: "20" });
    if (action !== "all") qs.set("action", action);
    const res = await adminApi<ListEnvelope<AuditRow>>(`/api/admin/audit-logs?${qs.toString()}`);
    if (res.status === 200 && res.data) {
      setAuditData(res.data);
      setAuditError(null);
    } else if (res.status === 403) setDenied(true);
    else setAuditError(res.message ?? "Could not load audit logs. Please retry.");
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    const res = await adminApi<UserDetail>(`/api/admin/users/${id}`);
    if (res.status === 200 && res.data) setDetail(res.data);
    else {
      setBanner({ kind: "error", text: res.message ?? "Could not load that user." });
      setSelectedId(null);
    }
    setDetailLoading(false);
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadAnalytics(30);
  }, [loadAnalytics]);

  useEffect(() => {
    if (tab === "users") void loadUsers(usersPage);
  }, [tab, usersPage, loadUsers]);

  useEffect(() => {
    if (tab === "memberships") void loadGrants(grantsPage);
  }, [tab, grantsPage, loadGrants]);

  useEffect(() => {
    if (tab === "moderation") void loadRestrictions();
  }, [tab, loadRestrictions]);

  useEffect(() => {
    if (tab === "audit") void loadAudit(auditPage, auditAction);
  }, [tab, auditPage, auditAction, loadAudit]);

  const openUser = useCallback(
    (id: string) => {
      setSelectedId(id);
      setArmKey(null);
      setDetail(null);
      void loadDetail(id);
    },
    [loadDetail]
  );

  const refreshCurrent = useCallback(async () => {
    setRefreshing(true);
    await loadOverview();
    await loadAnalytics(analyticsDays);
    if (tab === "users") await loadUsers(usersPage);
    if (tab === "memberships") await loadGrants(grantsPage);
    if (tab === "moderation") await loadRestrictions();
    if (tab === "audit") await loadAudit(auditPage, auditAction);
    if (selectedId) await loadDetail(selectedId);
    setRefreshing(false);
  }, [loadOverview, loadUsers, loadGrants, loadRestrictions, loadAudit, loadDetail, tab, usersPage, grantsPage, auditPage, auditAction, selectedId, analyticsDays, loadAnalytics]);

  async function runAction(path: string, payload: Record<string, unknown>, successText: string) {
    setBusy(true);
    const res = await adminApi(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setBusy(false);
    setArmKey(null);
    if (res.status >= 200 && res.status < 300) {
      setBanner({ kind: "success", text: successText });
      await refreshCurrent();
      return true;
    }
    setBanner({ kind: "error", text: res.message ?? "The action could not be completed." });
    return false;
  }

  const membershipSegments = useMemo(() => {
    if (!stats) return [];
    const m = stats.membership;
    return [
      { label: "Free", value: m.free, color: "#9aa3b2" },
      { label: "Pro (paid)", value: m.paid_pro, color: MEMBERSHIP_TIERS.pro.colors.c1 },
      { label: "Pro (manual)", value: m.manual_pro, color: "#8E4EC6" },
      { label: "Team (paid)", value: m.paid_team, color: MEMBERSHIP_TIERS.team.colors.c1 },
      { label: "Team (manual)", value: m.manual_team, color: "#B07D2B" },
      { label: "Developer", value: m.developer, color: MEMBERSHIP_TIERS.developer.colors.c2 },
    ].filter((s) => s.value > 0 || s.label === "Free");
  }, [stats]);

  // ---------------------------------------------------------- denied / loading
  if (denied === null) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: "22vh 20px", color: "var(--muted)", fontSize: 14.5 }}>
        <Loader2 size={28} style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        Verifying Developer session…
      </div>
    );
  }
  if (denied) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "16vh 20px" }}>
        <div style={{ ...cardStyle, maxWidth: 480, width: "100%", textAlign: "center", padding: "38px 32px" }}>
          <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 56, height: 56, borderRadius: 18, background: "var(--blue-soft)", color: "var(--blue)", marginBottom: 16 }}>
            <Lock size={26} />
          </span>
          <h1 className="font-display" style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 8px" }}>
            Developer access required
          </h1>
          <p style={{ fontSize: 14, lineHeight: 1.65, color: "var(--muted)", margin: 0 }}>
            The Developer Control Center is only available to the verified Developer account.
            This page never grants access on its own — every API behind it re-verifies your
            session server-side.
          </p>
          <Link href="/app" className="btn btn-dark" style={{ display: "inline-flex", marginTop: 22, padding: "11px 22px", fontSize: 14 }}>
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }

  const p = stats?.platform;
  const m = stats?.membership;
  const a = stats?.activity;
  const analytics30 = analyticsData && analyticsData.days === 30 ? analyticsData : null;
  const rangeControl = (
    <div
      style={{ display: "inline-flex", gap: 4, padding: 4, borderRadius: 999, background: "var(--bg-soft)", border: "1px solid var(--line)" }}
      role="group"
      aria-label="Analytics date range"
    >
      {ANALYTICS_DAY_OPTIONS.map((d) => (
        <button
          key={d}
          type="button"
          aria-pressed={analyticsDays === d}
          disabled={analyticsLoading}
          onClick={() => {
            setAnalyticsDays(d);
            void loadAnalytics(d);
          }}
          style={{
            padding: "7px 16px",
            borderRadius: 999,
            border: "none",
            fontSize: 13,
            fontWeight: analyticsDays === d ? 700 : 600,
            cursor: analyticsLoading ? "not-allowed" : "pointer",
            opacity: analyticsLoading ? 0.55 : 1,
            color: analyticsDays === d ? "#fff" : "var(--ink-2)",
            background: analyticsDays === d ? "var(--ink)" : "transparent",
            transition: "all .2s",
          }}
        >
          {d === 7 ? "7 days" : d === 30 ? "30 days" : "90 days"}
        </button>
      ))}
    </div>
  );

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "30px 22px 90px" }}>
      {/* header */}
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 18, flexWrap: "wrap" }}>
        <div>
          <p className="eyebrow">Developer only · server-verified session</p>
          <h1 className="font-display" style={{ fontSize: 34, fontWeight: 720, letterSpacing: "-0.025em", margin: "10px 0 6px" }}>
            Developer{" "}
            <em style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontWeight: 400, letterSpacing: 0 }}>Control Center</em>
          </h1>
          <p style={{ fontSize: 14, color: "var(--muted)", margin: 0, maxWidth: 560, lineHeight: 1.6 }}>
            Platform administration with genuine database statistics. Every privileged action is
            authorized server-side and written to the audit log.
            {stats?.generated_at ? ` Updated ${fmtDateTime(stats.generated_at)}.` : ""}
          </p>
        </div>
        <button onClick={() => void refreshCurrent()} className="btn btn-ghost" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "10px 18px", fontSize: 13.5 }}>
          <RefreshCw size={15} style={{ animation: refreshing ? "spin 1s linear infinite" : undefined }} /> Refresh
        </button>
      </div>

      {banner && (
        <div
          role="status"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginTop: 20,
            padding: "13px 18px",
            borderRadius: 16,
            fontSize: 14,
            fontWeight: 600,
            color: banner.kind === "success" ? "#065f46" : "#b91c1c",
            background: banner.kind === "success" ? "#ecfdf5" : "#fef2f2",
            border: `1px solid ${banner.kind === "success" ? "#a7f3d0" : "#fecaca"}`,
          }}
        >
          <CheckCircle2 size={18} style={{ flexShrink: 0, display: banner.kind === "success" ? undefined : "none" }} />
          <span style={{ flex: 1 }}>{banner.text}</span>
          <button aria-label="Dismiss" onClick={() => setBanner(null)} style={{ background: "transparent", border: "none", cursor: "pointer", color: "inherit", display: "inline-flex" }}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* tabs */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 24, marginBottom: 24 }}>
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-pressed={active}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                padding: "9px 16px",
                borderRadius: 999,
                fontSize: 13.5,
                fontWeight: active ? 700 : 600,
                cursor: "pointer",
                color: active ? "#fff" : "var(--ink-2)",
                background: active ? "var(--ink)" : "var(--surface)",
                border: `1px solid ${active ? "var(--ink)" : "var(--line-2)"}`,
                transition: "all .2s",
              }}
            >
              <Icon size={15} style={{ color: active ? "#7ea2ff" : "var(--muted)" }} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ---------------------------------------------------------- OVERVIEW */}
      {tab === "overview" && loadFailed && !stats && (
        <TabErrorCard
          message="Platform statistics are unavailable right now."
          onRetry={() => void loadOverview()}
        />
      )}
      {tab === "overview" && stats && p && m && a && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 16 }}>
            <StatCard label="Total registered users" value={fmtNum(p.total_users)} sub={`${fmtNum(p.verified_users)} verified · ${fmtNum(p.unverified_users)} unverified`} />
            <StatCard label="Active users (30 days)" value={fmtNum(p.active_users_30d)} sub="Presence, operations or history in 30d" />
            <StatCard
              label="File operations (all time)"
              value={fmtNum(a.total_operations)}
              sub={
                <>
                  <span>{`${fmtNum(a.operations_today)} today · ${fmtNum(a.operations_this_month)} this month`}</span>
                  {analytics30 ? (
                    <span style={{ display: "inline-flex", marginTop: 6 }}>
                      <DeltaChip current={analytics30.totals.operations} previous={analytics30.previous.operations} label="last 30d" />
                    </span>
                  ) : null}
                </>
              }
            />
            <StatCard
              label="Credits consumed"
              value={fmtNum(a.credits_consumed)}
              sub={
                <>
                  <span>{`${fmtNum(a.referral_rewards_distributed)} referral rewards distributed`}</span>
                  {analytics30 ? (
                    <span style={{ display: "inline-flex", marginTop: 6 }}>
                      <DeltaChip current={analytics30.totals.credits_consumed} previous={analytics30.previous.credits_consumed} invert label="last 30d" />
                    </span>
                  ) : null}
                </>
              }
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16, marginTop: 16 }}>
            <ChartCard title="User growth" description="New registrations per day over the last 30 days (UTC). Hover — or focus the chart and use arrow keys — to inspect a day.">
              <BarSeries data={stats.registrations_30d} height={170} label="New sign-ups" />
              <div style={{ display: "flex", gap: 22, marginTop: 14, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, color: "var(--muted)" }}>Today <strong style={{ color: "var(--ink)" }}>{fmtNum(p.new_today)}</strong></span>
                <span style={{ fontSize: 13, color: "var(--muted)" }}>This week <strong style={{ color: "var(--ink)" }}>{fmtNum(p.new_this_week)}</strong></span>
                <span style={{ fontSize: 13, color: "var(--muted)" }}>This month <strong style={{ color: "var(--ink)" }}>{fmtNum(p.new_this_month)}</strong></span>
              </div>
            </ChartCard>
            <ChartCard title="Membership distribution" description="All registered accounts by their current plan, including suspended and banned accounts.">
              <Donut segments={membershipSegments} total={p.total_users} centerLabel="accounts" />
            </ChartCard>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16, marginTop: 16 }}>
            <ChartCard title="Membership overview" description="Account counts by current tier.">
              <div style={{ display: "grid", gap: 9, fontSize: 14 }}>
                {[
                  ["Free", m.free],
                  ["Pro", m.pro],
                  ["Team", m.team],
                  ["Developer", m.developer],
                  ["Suspended", m.suspended],
                  ["Banned", m.banned],
                ].map(([label, v]) => (
                  <div key={label as string} style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--ink-2)" }}>{label}</span>
                    <strong>{fmtNum(v as number)}</strong>
                  </div>
                ))}
              </div>
            </ChartCard>
            <ChartCard title="Most-used tools" description="Most frequent file operations across all recorded usage.">
              <ToolBars tools={stats.top_tools} />
            </ChartCard>
            <ChartCard title="Operations trend" description="File operations performed per day over the last 30 days (UTC).">
              <BarSeries data={stats.operations_30d} color="#0ea5a4" height={150} label="Operations" />
            </ChartCard>
          </div>
        </motion.div>
      )}

      {/* ---------------------------------------------------------- USERS */}
      {tab === "users" && usersError && !usersData && (
        <TabErrorCard message={usersError} onRetry={() => void loadUsers(usersPage)} />
      )}
      {tab === "users" && !(usersError && !usersData) && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <div style={cardStyle}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ position: "relative", flex: "1 1 240px" }}>
                <Search size={16} style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: "var(--faint)" }} />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setUsersPage(1);
                    window.clearTimeout(searchTimer.current);
                    searchTimer.current = window.setTimeout(() => void loadUsers(1), 350);
                  }}
                  placeholder="Search username or email…"
                  style={{ ...inputStyle, paddingLeft: 38 }}
                  aria-label="Search users"
                />
              </div>
              <select value={tierFilter} onChange={(e) => { setTierFilter(e.target.value); setUsersPage(1); }} style={selectStyle} aria-label="Filter by membership">
                <option value="all">All memberships</option>
                <option value="free">Free</option>
                <option value="pro">Pro</option>
                <option value="team">Team</option>
                <option value="developer">Developer</option>
              </select>
              <select value={verifiedFilter} onChange={(e) => { setVerifiedFilter(e.target.value); setUsersPage(1); }} style={selectStyle} aria-label="Filter by verification">
                <option value="all">Verified + unverified</option>
                <option value="verified">Verified only</option>
                <option value="unverified">Unverified only</option>
              </select>
              <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setUsersPage(1); }} style={selectStyle} aria-label="Filter by account status">
                <option value="all">Any status</option>
                <option value="none">Active accounts</option>
                <option value="suspended">Suspended</option>
                <option value="banned">Banned</option>
              </select>
              <select value={sortFilter} onChange={(e) => { setSortFilter(e.target.value); setUsersPage(1); }} style={selectStyle} aria-label="Sort by registration date">
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </div>

            <div style={{ overflowX: "auto", marginTop: 18 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5, minWidth: 780 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--faint)", fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    <th style={{ padding: "8px 10px" }}>User</th>
                    <th style={{ padding: "8px 10px" }}>Email</th>
                    <th style={{ padding: "8px 10px" }}>Joined</th>
                    <th style={{ padding: "8px 10px" }}>Verified</th>
                    <th style={{ padding: "8px 10px" }}>Membership</th>
                    <th style={{ padding: "8px 10px" }}>Status</th>
                    <th style={{ padding: "8px 10px" }}>Last activity</th>
                    <th style={{ padding: "8px 10px" }}>Ops</th>
                  </tr>
                </thead>
                <tbody>
                  {(usersData?.rows ?? []).map((u) => (
                    <tr
                      key={u.id}
                      onClick={() => openUser(u.id)}
                      style={{ cursor: "pointer", borderTop: "1px solid var(--line)" }}
                    >
                      <td style={{ padding: "12px 10px" }}>
                        <div style={{ fontWeight: 650, color: "var(--ink)" }}>{u.display_name || u.username || "—"}</div>
                        {u.username ? <div style={{ fontSize: 12, color: "var(--faint)" }}>@{u.username}</div> : null}
                      </td>
                      <td style={{ padding: "12px 10px", color: "var(--ink-2)" }}>{u.email}</td>
                      <td style={{ padding: "12px 10px", color: "var(--muted)", whiteSpace: "nowrap" }}>{fmtDate(u.created_at)}</td>
                      <td style={{ padding: "12px 10px" }}>
                        <span style={{ fontSize: 12, fontWeight: 650, color: u.email_verified ? "#065f46" : "#92400e" }}>
                          {u.email_verified ? "Verified" : "Unverified"}
                        </span>
                      </td>
                      <td style={{ padding: "12px 10px" }}>
                        <TierPill tier={u.tier} source={u.tier_source} />
                      </td>
                      <td style={{ padding: "12px 10px" }}>
                        <RestrictionPill restriction={u.restriction} />
                      </td>
                      <td style={{ padding: "12px 10px", color: "var(--muted)", whiteSpace: "nowrap" }}>{fmtDateTime(u.last_activity_at)}</td>
                      <td style={{ padding: "12px 10px", color: "var(--muted)" }}>{fmtNum(u.operations_count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {usersData && usersData.rows.length === 0 && (
                <p style={{ color: "var(--muted)", fontSize: 14, padding: "26px 10px", textAlign: "center" }}>No users match these filters.</p>
              )}
            </div>
            {usersData && (
              <Pager
                page={usersData.page}
                totalPages={usersData.total_pages}
                total={usersData.total}
                onPage={(pg) => { setUsersPage(pg); void loadUsers(pg); }}
              />
            )}
          </div>
        </motion.div>
      )}

      {/* ---------------------------------------------------------- MEMBERSHIPS */}
      {tab === "memberships" && grantsError && !grantsData && (
        <TabErrorCard message={grantsError} onRetry={() => void loadGrants(grantsPage)} />
      )}
      {tab === "memberships" && !(grantsError && !grantsData) && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <div style={cardStyle}>
            <Eyebrow>Manually granted memberships</Eyebrow>
            <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.65, margin: "0 0 16px" }}>
              Complimentary Pro/Team grants live here as server-side entitlement overrides — never as
              payment records. A genuine paid subscription always takes precedence and can never be
              overwritten by a grant.
            </p>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5, minWidth: 760 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--faint)", fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    <th style={{ padding: "8px 10px" }}>User</th>
                    <th style={{ padding: "8px 10px" }}>Tier</th>
                    <th style={{ padding: "8px 10px" }}>State</th>
                    <th style={{ padding: "8px 10px" }}>Granted</th>
                    <th style={{ padding: "8px 10px" }}>Expires</th>
                    <th style={{ padding: "8px 10px" }}>Reason</th>
                    <th style={{ padding: "8px 10px" }} />
                  </tr>
                </thead>
                <tbody>
                  {(grantsData?.rows ?? []).map((g) => (
                    <tr key={g.id} style={{ borderTop: "1px solid var(--line)" }}>
                      <td style={{ padding: "12px 10px" }}>
                        <div style={{ fontWeight: 650 }}>{g.display_name || g.username || "—"}</div>
                        <div style={{ fontSize: 12, color: "var(--faint)" }}>{g.email}</div>
                      </td>
                      <td style={{ padding: "12px 10px" }}>
                        <TierPill tier={g.tier} source="manual_grant" />
                      </td>
                      <td style={{ padding: "12px 10px" }}>
                        <span
                          style={{
                            padding: "3px 10px",
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: g.grant_state === "active" ? "#065f46" : g.grant_state === "expired" ? "#92400e" : "#6b7280",
                            background: g.grant_state === "active" ? "#ecfdf5" : g.grant_state === "expired" ? "#fffbeb" : "#f3f4f6",
                          }}
                        >
                          {g.grant_state}
                        </span>
                      </td>
                      <td style={{ padding: "12px 10px", color: "var(--muted)", whiteSpace: "nowrap" }}>{fmtDate(g.created_at)}</td>
                      <td style={{ padding: "12px 10px", color: "var(--muted)", whiteSpace: "nowrap" }}>{g.expires_at ? fmtDate(g.expires_at) : "No expiry"}</td>
                      <td style={{ padding: "12px 10px", color: "var(--ink-2)", maxWidth: 220 }}>{g.reason || "—"}</td>
                      <td style={{ padding: "12px 10px" }}>
                        <button onClick={() => openUser(g.user_id)} className="btn btn-ghost" style={{ padding: "7px 14px", fontSize: 12.5 }}>
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {grantsData && grantsData.rows.length === 0 && (
                <p style={{ color: "var(--muted)", fontSize: 14, padding: "26px 10px", textAlign: "center" }}>
                  No manual memberships yet. Open a user in the Users tab to grant one.
                </p>
              )}
            </div>
            {grantsData && (
              <Pager page={grantsData.page} totalPages={grantsData.total_pages} total={grantsData.total} onPage={(pg) => { setGrantsPage(pg); void loadGrants(pg); }} />
            )}
          </div>
        </motion.div>
      )}

      {/* ---------------------------------------------------------- MODERATION */}
      {tab === "moderation" && restrictionsError && !restrictionsData && (
        <TabErrorCard message={restrictionsError} onRetry={() => void loadRestrictions()} />
      )}
      {tab === "moderation" && !(restrictionsError && !restrictionsData) && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <div style={cardStyle}>
            <Eyebrow>Currently restricted accounts</Eyebrow>
            <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.65, margin: "0 0 16px" }}>
              Suspended and banned users immediately lose access to protected operations (file
              operations, credits, code redemption). Their account data and payment history are
              preserved — moderation never deletes an account.
            </p>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5, minWidth: 720 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--faint)", fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    <th style={{ padding: "8px 10px" }}>User</th>
                    <th style={{ padding: "8px 10px" }}>Restriction</th>
                    <th style={{ padding: "8px 10px" }}>Since</th>
                    <th style={{ padding: "8px 10px" }}>Ends</th>
                    <th style={{ padding: "8px 10px" }}>Reason</th>
                    <th style={{ padding: "8px 10px" }} />
                  </tr>
                </thead>
                <tbody>
                  {(restrictionsData?.rows ?? []).map((r) => (
                    <tr key={r.id} style={{ borderTop: "1px solid var(--line)" }}>
                      <td style={{ padding: "12px 10px" }}>
                        <div style={{ fontWeight: 650 }}>{r.display_name || r.username || "—"}</div>
                        <div style={{ fontSize: 12, color: "var(--faint)" }}>{r.email}</div>
                      </td>
                      <td style={{ padding: "12px 10px" }}>
                        <RestrictionPill restriction={{ id: r.id, kind: r.kind, reason: r.reason }} />
                      </td>
                      <td style={{ padding: "12px 10px", color: "var(--muted)", whiteSpace: "nowrap" }}>{fmtDate(r.created_at)}</td>
                      <td style={{ padding: "12px 10px", color: "var(--muted)", whiteSpace: "nowrap" }}>{r.expires_at ? fmtDate(r.expires_at) : "Permanent"}</td>
                      <td style={{ padding: "12px 10px", color: "var(--ink-2)", maxWidth: 240 }}>{r.reason}</td>
                      <td style={{ padding: "12px 10px" }}>
                        <button onClick={() => openUser(r.user_id)} className="btn btn-ghost" style={{ padding: "7px 14px", fontSize: 12.5 }}>
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {restrictionsData && restrictionsData.rows.length === 0 && (
                <p style={{ color: "var(--muted)", fontSize: 14, padding: "26px 10px", textAlign: "center" }}>No accounts are currently suspended or banned.</p>
              )}
            </div>
          </div>

          <div style={{ ...cardStyle, marginTop: 16 }}>
            <Eyebrow>Recent moderation events</Eyebrow>
            <div style={{ display: "grid", gap: 10 }}>
              {(restrictionsData?.recent ?? []).map((r) => (
                <div key={r.id} style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 13.5, flexWrap: "wrap" }}>
                  <RestrictionPill restriction={{ id: r.id, kind: r.kind, reason: r.reason }} />
                  <span style={{ color: "var(--ink-2)" }}>{r.email}</span>
                  <span style={{ color: "var(--muted)" }}>{fmtDateTime(r.created_at)}{r.lifted_at ? " · lifted" : ""}</span>
                  <span style={{ color: "var(--faint)" }}>{r.reason}</span>
                </div>
              ))}
              {restrictionsData && restrictionsData.recent.length === 0 && (
                <p style={{ color: "var(--muted)", fontSize: 13.5, margin: 0 }}>No moderation actions recorded yet.</p>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* ---------------------------------------------------------- ANALYTICS */}
      {tab === "analytics" && analyticsError && (
        <div style={{ marginBottom: 16 }}>
          <TabErrorCard
            message="Analytics are unavailable right now."
            onRetry={() => void loadAnalytics(analyticsDays)}
          />
        </div>
      )}
      {tab === "analytics" && !analyticsError && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 18 }}>
            <div style={{ minWidth: 0 }}>
              <Eyebrow>Analytics</Eyebrow>
              <h2 className="font-display" style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 6px" }}>
                Usage analytics
              </h2>
              <p style={{ fontSize: 13.5, color: "var(--muted)", margin: 0, maxWidth: 540, lineHeight: 1.6 }}>
                Every figure is computed live from the platform database for the selected window.
                Percentage changes compare against the previous window of the same length.
              </p>
            </div>
            {rangeControl}
          </div>

          {!analyticsData ? (
            <div style={{ display: "grid", gap: 16 }} aria-busy="true">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 16 }}>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} style={cardStyle}>
                    <ChartSkeleton height={64} />
                  </div>
                ))}
              </div>
              <ChartCard title="Activity trends" description="Loading genuine activity from the database…">
                <ChartSkeleton height={230} />
              </ChartCard>
              <p role="status" style={{ fontSize: 12.5, color: "var(--muted)", margin: 0 }}>
                Loading analytics from the database…
              </p>
            </div>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 16 }} aria-busy={analyticsLoading}>
                <StatCard
                  label="Operations"
                  value={fmtNum(analyticsData.totals.operations)}
                  sub={
                    <>
                      <span>{`Last ${analyticsData.days} days (UTC)`}</span>
                      <span style={{ display: "inline-flex", marginTop: 6 }}>
                        <DeltaChip current={analyticsData.totals.operations} previous={analyticsData.previous.operations} />
                      </span>
                    </>
                  }
                />
                <StatCard
                  label="New sign-ups"
                  value={fmtNum(analyticsData.totals.registrations)}
                  sub={
                    <>
                      <span>{`Last ${analyticsData.days} days (UTC)`}</span>
                      <span style={{ display: "inline-flex", marginTop: 6 }}>
                        <DeltaChip current={analyticsData.totals.registrations} previous={analyticsData.previous.registrations} />
                      </span>
                    </>
                  }
                />
                <StatCard
                  label="Credits consumed"
                  value={fmtNum(analyticsData.totals.credits_consumed)}
                  sub={
                    <>
                      <span>{`Last ${analyticsData.days} days (UTC)`}</span>
                      <span style={{ display: "inline-flex", marginTop: 6 }}>
                        <DeltaChip current={analyticsData.totals.credits_consumed} previous={analyticsData.previous.credits_consumed} invert />
                      </span>
                    </>
                  }
                />
                <StatCard
                  label="Referral rewards"
                  value={fmtNum(analyticsData.totals.referral_rewards)}
                  sub={
                    <>
                      <span>{`Credits issued, last ${analyticsData.days} days`}</span>
                      <span style={{ display: "inline-flex", marginTop: 6 }}>
                        <DeltaChip current={analyticsData.totals.referral_rewards} previous={analyticsData.previous.referral_rewards} />
                      </span>
                    </>
                  }
                />
              </div>

              <div style={{ marginTop: 16 }}>
                <ChartCard
                  title="Activity trends"
                  description={`Daily operations, new sign-ups and credits consumed over the last ${analyticsData.days} days (UTC). Hover the chart — or focus it and use arrow keys — to inspect a day; use the legend to toggle a series.`}
                >
                  <ActivityChart
                    series={[
                      { id: "operations", label: "Operations", color: "#245bff", data: analyticsData.operations },
                      { id: "registrations", label: "New sign-ups", color: "#8E4EC6", data: analyticsData.registrations },
                      { id: "credits", label: "Credits consumed", color: "#E8A13D", data: analyticsData.credits_consumed_series },
                    ]}
                  />
                </ChartCard>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16, marginTop: 16 }}>
                <ChartCard title="Tool categories" description={`Operations in the last ${analyticsData.days} days, grouped by tool type.`}>
                  {analyticsData.tool_categories.image + analyticsData.tool_categories.pdf + analyticsData.tool_categories.other > 0 ? (
                    <Donut
                      segments={[
                        { label: "Image tools", value: analyticsData.tool_categories.image, color: "#245bff" },
                        { label: "PDF tools", value: analyticsData.tool_categories.pdf, color: "#8E4EC6" },
                        { label: "Other tools", value: analyticsData.tool_categories.other, color: "#9aa3b2" },
                      ]}
                      total={analyticsData.tool_categories.image + analyticsData.tool_categories.pdf + analyticsData.tool_categories.other}
                      centerLabel="operations"
                    />
                  ) : (
                    <ChartEmpty compact title="No operations in this period" body="Image, PDF and other tool usage will chart here once files are processed in the selected window." />
                  )}
                </ChartCard>

                <ChartCard title="Credits & referrals" description={`Credits consumed and referral rewards issued over the last ${analyticsData.days} days (UTC).`}>
                  <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ color: "var(--ink-2)" }}>Credits consumed</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                        <DeltaChip current={analyticsData.totals.credits_consumed} previous={analyticsData.previous.credits_consumed} invert />
                        <strong>{fmtNum(analyticsData.totals.credits_consumed)}</strong>
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ color: "var(--ink-2)" }}>Referral rewards issued</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                        <DeltaChip current={analyticsData.totals.referral_rewards} previous={analyticsData.previous.referral_rewards} />
                        <strong>{fmtNum(analyticsData.totals.referral_rewards)}</strong>
                      </span>
                    </div>
                    {a ? (
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--ink-2)" }}>Completed referrals (all time)</span>
                        <strong>{fmtNum(a.completed_referrals)}</strong>
                      </div>
                    ) : null}
                    <p style={{ fontSize: 12.5, color: "var(--faint)", margin: "2px 0 0", lineHeight: 1.6 }}>
                      Inviters earn 40 bonus credits per completed referral; the invitee receives 20.
                      Totals are summed from the genuine credit ledger.
                    </p>
                    {analyticsData.referral_rewards_series.some((d) => d.count > 0) ? (
                      <div style={{ marginTop: 6 }}>
                        <p style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--faint)", fontWeight: 700, margin: "0 0 10px" }}>
                          Referral rewards per day
                        </p>
                        <BarSeries data={analyticsData.referral_rewards_series} color="#8E4EC6" height={90} label="Referral rewards" />
                      </div>
                    ) : null}
                  </div>
                </ChartCard>
              </div>

              <div style={{ marginTop: 16 }}>
                <ChartCard title="Most-used tools" description={`Operations by tool over the last ${analyticsData.days} days, most frequent first.`}>
                  <ToolBars tools={analyticsData.top_tools} />
                </ChartCard>
              </div>

              {m && a ? (
                <>
                  <div style={{ marginTop: 16 }}>
                    <ChartCard title="Membership split · paid vs manual" description="Current Pro and Team accounts by acquisition — genuine subscriptions versus Developer-granted access.">
                      <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: 420 }}>
                          <thead>
                            <tr style={{ textAlign: "left", color: "var(--faint)", fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                              <th style={{ padding: "8px 10px" }}>Tier</th>
                              <th style={{ padding: "8px 10px" }}>Paid</th>
                              <th style={{ padding: "8px 10px" }}>Manual grant</th>
                              <th style={{ padding: "8px 10px" }}>Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[
                              ["Pro", m.paid_pro, m.manual_pro, m.pro],
                              ["Team", m.paid_team, m.manual_team, m.team],
                            ].map(([label, paid, manual, total]) => (
                              <tr key={label as string} style={{ borderTop: "1px solid var(--line)" }}>
                                <td style={{ padding: "12px 10px", fontWeight: 650 }}>{label}</td>
                                <td style={{ padding: "12px 10px" }}>{fmtNum(paid as number)}</td>
                                <td style={{ padding: "12px 10px" }}>{fmtNum(manual as number)}</td>
                                <td style={{ padding: "12px 10px" }}>{fmtNum(total as number)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p style={{ fontSize: 12.5, color: "var(--faint)", margin: "14px 0 0", lineHeight: 1.6 }}>
                        Paid counts come from verified plan entitlements; manual counts are Developer-granted
                        overrides currently in effect. The Developer account ({fmtNum(m.developer)}) sits above
                        both and is never counted as paid.
                      </p>
                    </ChartCard>
                  </div>

                  <div style={{ marginTop: 16 }}>
                    <ChartCard title="All-time totals" description="Cumulative platform activity across all recorded history.">
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: "12px 28px", fontSize: 14 }}>
                        {[
                          ["Total operations", a.total_operations],
                          ["Operations today", a.operations_today],
                          ["Operations this month", a.operations_this_month],
                          ["File history records", a.total_file_history],
                          ["Credits consumed", a.credits_consumed],
                          ["Referral rewards distributed", a.referral_rewards_distributed],
                        ].map(([label, v]) => (
                          <div key={label as string} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                            <span style={{ color: "var(--ink-2)" }}>{label}</span>
                            <strong>{fmtNum(v as number)}</strong>
                          </div>
                        ))}
                      </div>
                    </ChartCard>
                  </div>
                </>
              ) : null}
            </>
          )}
        </motion.div>
      )}

      {/* ---------------------------------------------------------- AUDIT */}
      {tab === "audit" && auditError && !auditData && (
        <TabErrorCard message={auditError} onRetry={() => void loadAudit(auditPage, auditAction)} />
      )}
      {tab === "audit" && !(auditError && !auditData) && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <div style={cardStyle}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <Eyebrow>Audit logs</Eyebrow>
              <select
                value={auditAction}
                onChange={(e) => { setAuditAction(e.target.value); setAuditPage(1); }}
                style={{ ...selectStyle, marginBottom: 14 }}
                aria-label="Filter by action"
              >
                <option value="all">All actions</option>
                <option value="membership_grant">Membership granted</option>
                <option value="membership_revoke">Membership revoked</option>
                <option value="account_suspend">Account suspended</option>
                <option value="account_ban">Account banned</option>
                <option value="account_unsuspend">Suspension lifted</option>
                <option value="account_unban">Ban lifted</option>
              </select>
            </div>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 14px" }}>
              Append-only and server-generated: each row is written in the same transaction as the
              action it records.
            </p>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5, minWidth: 780 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--faint)", fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    <th style={{ padding: "8px 10px" }}>Time</th>
                    <th style={{ padding: "8px 10px" }}>Action</th>
                    <th style={{ padding: "8px 10px" }}>Target</th>
                    <th style={{ padding: "8px 10px" }}>Actor</th>
                    <th style={{ padding: "8px 10px" }}>Change</th>
                    <th style={{ padding: "8px 10px" }}>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {(auditData?.rows ?? []).map((r) => (
                    <tr key={r.id} style={{ borderTop: "1px solid var(--line)" }}>
                      <td style={{ padding: "12px 10px", color: "var(--muted)", whiteSpace: "nowrap" }}>{fmtDateTime(r.createdAt)}</td>
                      <td style={{ padding: "12px 10px", fontWeight: 650, color: "var(--ink)", whiteSpace: "nowrap" }}>{AUDIT_LABELS[r.action] ?? r.action}</td>
                      <td style={{ padding: "12px 10px", color: "var(--ink-2)" }}>{r.targetEmail ?? r.targetUserId ?? "—"}</td>
                      <td style={{ padding: "12px 10px", color: "var(--muted)" }}>{r.actorEmail}</td>
                      <td style={{ padding: "12px 10px", color: "var(--ink-2)", whiteSpace: "nowrap" }}>{describeAudit(r.action, r.previousState ?? {}, r.newState ?? {})}</td>
                      <td style={{ padding: "12px 10px", color: "var(--muted)", maxWidth: 220 }}>{r.reason || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {auditData && auditData.rows.length === 0 && (
                <p style={{ color: "var(--muted)", fontSize: 14, padding: "26px 10px", textAlign: "center" }}>No audit events yet. Grants, revokes and moderation actions will appear here.</p>
              )}
            </div>
            {auditData && (
              <Pager page={auditData.page} totalPages={auditData.total_pages} total={auditData.total} onPage={(pg) => { setAuditPage(pg); void loadAudit(pg, auditAction); }} />
            )}
          </div>
        </motion.div>
      )}

      {/* ---------------------------------------------------------- PAYMENTS */}
      {tab === "payments" && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <AdminPaymentsSection currentUserId={user?.id} />
        </motion.div>
      )}

      {/* ---------------------------------------------------------- USER DETAIL DRAWER */}
      {selectedId && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            onClick={() => setSelectedId(null)}
            style={{ position: "fixed", inset: 0, background: "rgba(17,19,24,.45)", zIndex: 60 }}
          />
          <motion.div
            initial={{ x: "104%" }}
            animate={{ x: 0 }}
            exit={{ x: "104%" }}
            transition={{ type: "spring", stiffness: 300, damping: 34 }}
            style={{
              position: "fixed",
              top: 0,
              right: 0,
              bottom: 0,
              width: "min(560px, 94vw)",
              background: "var(--bg)",
              overflowY: "auto",
              zIndex: 61,
              boxShadow: "0 30px 70px rgba(17,19,24,.35)",
              padding: "26px 24px 60px",
            }}
          >
            <button
              aria-label="Close user details"
              onClick={() => setSelectedId(null)}
              style={{ position: "absolute", top: 18, right: 18, width: 38, height: 38, borderRadius: 999, border: "1px solid var(--line-2)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", zIndex: 2, cursor: "pointer" }}
            >
              <X size={17} />
            </button>

            {detailLoading || !detail ? (
              <div style={{ display: "flex", alignItems: "center", gap: 12, color: "var(--muted)", paddingTop: 60 }}>
                <Loader2 size={22} style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} /> Loading user…
              </div>
            ) : (
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", paddingRight: 48 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 48, height: 48, borderRadius: 16, background: "var(--blue-soft)", color: "var(--blue)" }}>
                    <UserRound size={22} />
                  </span>
                  <div>
                    <h2 className="font-display" style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 }}>
                      {detail.display_name || detail.username || "User"}
                    </h2>
                    <p style={{ fontSize: 13, color: "var(--muted)", margin: "2px 0 0" }}>{detail.email}</p>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
                  <TierPill tier={detail.tier} source={detail.tier_source} />
                  <RestrictionPill restriction={detail.restriction} />
                  <span style={{ fontSize: 12.5, fontWeight: 650, color: detail.email_verified ? "#065f46" : "#92400e", alignSelf: "center" }}>
                    {detail.email_verified ? "Email verified" : "Email unverified"}
                  </span>
                </div>

                {detail.is_developer && (
                  <div style={{ ...cardStyle, padding: 18, marginTop: 18, background: "#ecfdf5", borderColor: "#a7f3d0" }}>
                    <p style={{ fontSize: 13.5, lineHeight: 1.6, margin: 0, color: "#065f46", fontWeight: 600 }}>
                      <ShieldCheck size={15} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                      This is the protected Developer account. Membership changes and moderation
                      actions are structurally refused for it — the only authorized admin can
                      never be removed or locked out from here.
                    </p>
                  </div>
                )}

                <div style={{ ...cardStyle, marginTop: 18, padding: 20 }}>
                  <Eyebrow>Account</Eyebrow>
                  <div style={{ display: "grid", gap: 8, fontSize: 13.5 }}>
                    {[
                      ["Username", detail.username ? `@${detail.username}` : "—"],
                      ["Registered", fmtDateTime(detail.created_at)],
                      ["Last sign-in", fmtDateTime(detail.last_sign_in_at)],
                      ["Last activity", fmtDateTime(detail.usage.last_activity_at)],
                      ["Referral code", detail.referral_code ?? "—"],
                    ].map(([k, v]) => (
                      <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
                        <span style={{ color: "var(--muted)" }}>{k}</span>
                        <span style={{ fontWeight: 600, textAlign: "right" }}>{v}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ ...cardStyle, marginTop: 14, padding: 20 }}>
                  <Eyebrow>Membership &amp; entitlement source</Eyebrow>
                  <div style={{ display: "grid", gap: 8, fontSize: 13.5 }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "var(--muted)" }}>Current tier</span>
                      <TierPill tier={detail.tier} source={detail.tier_source} />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "var(--muted)" }}>Source</span>
                      <span style={{ fontWeight: 600 }}>
                        {detail.tier_source === "paid"
                          ? `Paid subscription${detail.entitlement ? ` · ${detail.entitlement.plan}` : ""}`
                          : detail.tier_source === "manual_grant"
                            ? "Manual Developer grant"
                            : detail.tier_source === "developer"
                              ? "Developer account"
                              : "Default (Free)"}
                      </span>
                    </div>
                    {detail.entitlement?.current_period_end && (
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--muted)" }}>Paid period ends</span>
                        <span style={{ fontWeight: 600 }}>{fmtDate(detail.entitlement.current_period_end)}</span>
                      </div>
                    )}
                    {detail.manual_grant && (
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--muted)" }}>Manual grant</span>
                        <span style={{ fontWeight: 600 }}>
                          {detail.manual_grant.tier} · {detail.manual_grant.effective ? "effective" : "recorded"} · until {detail.manual_grant.expires_at ? fmtDate(detail.manual_grant.expires_at) : "no expiry"}
                        </span>
                      </div>
                    )}
                  </div>
                  {detail.tier_source === "paid" && (
                    <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.6, margin: "12px 0 0" }}>
                      Protected: this user has a genuine paid subscription. Manual grants can never
                      overwrite it, and revoking manual access is unavailable while it is active.
                    </p>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 14 }}>
                  <div style={{ ...cardStyle, padding: 18 }}>
                    <Eyebrow>Credits</Eyebrow>
                    <div style={{ display: "grid", gap: 7, fontSize: 13.5 }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--muted)" }}>Bonus balance</span><strong>{fmtNum(detail.credits?.bonus_balance ?? 0)}</strong></div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--muted)" }}>Daily remaining</span><strong>{fmtNum(detail.credits?.daily_remaining ?? 0)}</strong></div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--muted)" }}>Consumed (all time)</span><strong>{fmtNum(detail.usage.credits_consumed)}</strong></div>
                    </div>
                  </div>
                  <div style={{ ...cardStyle, padding: 18 }}>
                    <Eyebrow>Usage &amp; referrals</Eyebrow>
                    <div style={{ display: "grid", gap: 7, fontSize: 13.5 }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--muted)" }}>Operations</span><strong>{fmtNum(detail.usage.total_operations)}</strong></div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--muted)" }}>Last 30 days</span><strong>{fmtNum(detail.usage.operations_30d)}</strong></div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--muted)" }}>Invited (completed)</span><strong>{detail.referrals.completed_count} / {detail.referrals.invited_count}</strong></div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "var(--muted)" }}>Referral earnings</span><strong>{fmtNum(detail.referrals.total_earned)}</strong></div>
                    </div>
                  </div>
                </div>

                {!detail.is_developer && (
                  <>
                    {/* grant / revoke */}
                    <div style={{ ...cardStyle, marginTop: 14, padding: 20 }}>
                      <Eyebrow>
                        <Gift size={13} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                        Membership actions
                      </Eyebrow>
                      <div style={{ display: "grid", gap: 12 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                          <div>
                            <label style={{ fontSize: 12.5, fontWeight: 650, display: "block", marginBottom: 6 }}>Grant tier</label>
                            <select value={grantTier} onChange={(e) => setGrantTier(e.target.value)} style={{ ...selectStyle, width: "100%" }}>
                              <option value="pro">Pro</option>
                              <option value="team">Team</option>
                            </select>
                          </div>
                          <div>
                            <label style={{ fontSize: 12.5, fontWeight: 650, display: "block", marginBottom: 6 }}>Duration</label>
                            <select value={grantDuration} onChange={(e) => setGrantDuration(e.target.value)} style={{ ...selectStyle, width: "100%" }}>
                              <option value="none">No expiry</option>
                              <option value="7">7 days</option>
                              <option value="30">30 days</option>
                              <option value="90">90 days</option>
                              <option value="365">1 year</option>
                              <option value="custom">Custom date…</option>
                            </select>
                          </div>
                        </div>
                        {grantDuration === "custom" && (
                          <input type="datetime-local" value={grantDate} onChange={(e) => setGrantDate(e.target.value)} style={inputStyle} aria-label="Grant expiry date" />
                        )}
                        <input value={grantReason} onChange={(e) => setGrantReason(e.target.value)} placeholder="Reason for granting (optional, audit-logged)" style={inputStyle} aria-label="Grant reason" />
                        <div>
                          <ConfirmButton
                            label={`Grant ${grantTier === "pro" ? "Pro" : "Team"}`}
                            confirmLabel="Confirm grant"
                            armed={armKey === "grant"}
                            onArm={() => setArmKey("grant")}
                            onConfirm={() =>
                              void runAction(
                                "/api/admin/memberships",
                                {
                                  userId: detail.id,
                                  tier: grantTier,
                                  durationDays: grantDuration !== "none" && grantDuration !== "custom" ? Number(grantDuration) : undefined,
                                  expiresAt: grantDuration === "custom" ? new Date(grantDate).toISOString() : undefined,
                                  reason: grantReason.trim() || undefined,
                                },
                                `${grantTier === "pro" ? "Pro" : "Team"} membership granted.`
                              )
                            }
                            disabled={busy || detail.tier_source === "paid" || (grantDuration === "custom" && !grantDate)}
                          />
                          {detail.tier_source === "paid" && (
                            <span style={{ fontSize: 12.5, color: "var(--muted)", marginLeft: 10 }}>Unavailable — paid subscription is protected.</span>
                          )}
                          {busy && armKey === "grant" ? <Loader2 size={16} style={{ marginLeft: 10, verticalAlign: "-3px", animation: "spin 1s linear infinite" }} /> : null}
                        </div>

                        {detail.manual_grant && (
                          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14 }}>
                            <input value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} placeholder="Reason for revoking (optional, audit-logged)" style={inputStyle} aria-label="Revoke reason" />
                            <div style={{ marginTop: 10 }}>
                              <ConfirmButton
                                label="Revoke manual membership"
                                confirmLabel="Confirm revoke"
                                armed={armKey === "revoke"}
                                onArm={() => setArmKey("revoke")}
                                onConfirm={() =>
                                  void runAction("/api/admin/memberships/revoke", { userId: detail.id, reason: revokeReason.trim() || undefined }, "Manual membership revoked — user returned to their eligible default.")
                                }
                                disabled={busy || detail.tier_source === "paid"}
                                danger
                              />
                              {detail.tier_source === "paid" && (
                                <span style={{ fontSize: 12.5, color: "var(--muted)", marginLeft: 10 }}>Paid subscription stays untouched.</span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* moderation */}
                    <div style={{ ...cardStyle, marginTop: 14, padding: 20 }}>
                      <Eyebrow>Moderation</Eyebrow>
                      {detail.restriction ? (
                        <div style={{ display: "grid", gap: 12 }}>
                          <RestrictionPill restriction={detail.restriction} />
                          <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.65, margin: 0 }}>
                            “{detail.restriction.reason}”
                            {(detail.restriction.expires_at || detail.restriction.expiresAt)
                              ? ` · ends ${fmtDateTime(detail.restriction.expires_at || detail.restriction.expiresAt)}`
                              : " · no scheduled end"}
                          </p>
                          <input value={liftReason} onChange={(e) => setLiftReason(e.target.value)} placeholder="Reason for lifting (optional, audit-logged)" style={inputStyle} aria-label="Lift reason" />
                          <div>
                            <ConfirmButton
                              label="Lift restriction"
                              confirmLabel="Confirm lift"
                              armed={armKey === "lift"}
                              onArm={() => setArmKey("lift")}
                              onConfirm={() =>
                                void runAction("/api/admin/moderation/lift", { userId: detail.id, reason: liftReason.trim() || undefined }, "Restriction lifted — account access restored.")
                              }
                              disabled={busy}
                            />
                          </div>
                        </div>
                      ) : (
                        <div style={{ display: "grid", gap: 12 }}>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                            <div>
                              <label style={{ fontSize: 12.5, fontWeight: 650, display: "block", marginBottom: 6 }}>Action</label>
                              <select value={restrictKind} onChange={(e) => setRestrictKind(e.target.value)} style={{ ...selectStyle, width: "100%" }}>
                                <option value="suspended">Suspend temporarily</option>
                                <option value="banned">Ban permanently</option>
                              </select>
                            </div>
                            {restrictKind === "suspended" && (
                              <div>
                                <label style={{ fontSize: 12.5, fontWeight: 650, display: "block", marginBottom: 6 }}>Suspension ends (optional)</label>
                                <input type="datetime-local" value={restrictDate} onChange={(e) => setRestrictDate(e.target.value)} style={inputStyle} aria-label="Suspension expiry" />
                              </div>
                            )}
                          </div>
                          <input value={restrictReason} onChange={(e) => setRestrictReason(e.target.value)} placeholder="Internal reason (required, audit-logged)" style={inputStyle} aria-label="Moderation reason" />
                          <div>
                            <ConfirmButton
                              label={restrictKind === "banned" ? "Ban account" : "Suspend account"}
                              confirmLabel={restrictKind === "banned" ? "Confirm ban" : "Confirm suspension"}
                              armed={armKey === "restrict"}
                              onArm={() => setArmKey("restrict")}
                              onConfirm={() =>
                                void runAction(
                                  "/api/admin/moderation/restrict",
                                  {
                                    userId: detail.id,
                                    kind: restrictKind,
                                    expiresAt: restrictKind === "suspended" && restrictDate ? new Date(restrictDate).toISOString() : undefined,
                                    reason: restrictReason.trim(),
                                  },
                                  restrictKind === "banned" ? "Account banned." : "Account suspended."
                                )
                              }
                              disabled={busy || !restrictReason.trim()}
                              danger
                            />
                            {!restrictReason.trim() && (
                              <span style={{ fontSize: 12.5, color: "var(--muted)", marginLeft: 10 }}>Add a reason first.</span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* history */}
                <div style={{ ...cardStyle, marginTop: 14, padding: 20 }}>
                  <Eyebrow>Grant history</Eyebrow>
                  {detail.grants_history.length === 0 ? (
                    <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>No manual grants recorded.</p>
                  ) : (
                    <div style={{ display: "grid", gap: 8 }}>
                      {detail.grants_history.map((g, i) => (
                        <div key={String(g.id ?? i)} style={{ fontSize: 13, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                          <TierPill tier={String(g.tier ?? "free")} source="manual_grant" />
                          <span style={{ color: "var(--muted)" }}>{String(g.grant_state ?? "")}</span>
                          <span style={{ color: "var(--faint)" }}>{fmtDate(String(g.created_at ?? ""))}</span>
                          {g.reason ? <span style={{ color: "var(--ink-2)" }}>“{String(g.reason)}”</span> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ ...cardStyle, marginTop: 14, padding: 20 }}>
                  <Eyebrow>Moderation history</Eyebrow>
                  {detail.restrictions_history.length === 0 ? (
                    <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>No suspensions or bans recorded.</p>
                  ) : (
                    <div style={{ display: "grid", gap: 8 }}>
                      {detail.restrictions_history.map((r, i) => (
                        <div key={String(r.id ?? i)} style={{ fontSize: 13, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                          <RestrictionPill restriction={{ id: String(r.id ?? i), kind: String(r.kind ?? "suspended"), reason: String(r.reason ?? "") }} />
                          <span style={{ color: "var(--muted)" }}>{String(r.state ?? "")}</span>
                          <span style={{ color: "var(--faint)" }}>{fmtDate(String(r.created_at ?? ""))}</span>
                          {r.reason ? <span style={{ color: "var(--ink-2)" }}>“{String(r.reason)}”</span> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ ...cardStyle, marginTop: 14, padding: 20 }}>
                  <Eyebrow>Audit history for this user</Eyebrow>
                  {detail.audit_history.length === 0 ? (
                    <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>No privileged actions recorded for this user.</p>
                  ) : (
                    <div style={{ display: "grid", gap: 10 }}>
                      {detail.audit_history.map((a) => (
                        <div key={a.id} style={{ fontSize: 13 }}>
                          <span style={{ fontWeight: 650 }}>{a.action}</span>{" "}
                          <span style={{ color: "var(--muted)" }}>
                            {describeAudit(a.action, a.previous_state ?? {}, a.new_state ?? {})} · {fmtDateTime(a.created_at)}
                          </span>
                          {a.reason ? <div style={{ color: "var(--ink-2)" }}>“{a.reason}”</div> : null}
                        </div>
                      ))}
                    </div>
                  )}
                  <p style={{ fontSize: 11.5, color: "var(--faint)", margin: "14px 0 0" }}>
                    Signed in as {user?.email ?? "Developer"}. Passwords, auth secrets, private
                    messages and file contents are never shown here.
                  </p>
                </div>
              </div>
            )}
          </motion.div>
        </>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
