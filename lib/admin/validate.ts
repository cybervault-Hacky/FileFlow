/**
 * Developer Control Center — shared pure validation helpers.
 * Client-safe (no server imports) so the UI and API routes validate
 * identically and the rules are unit-testable. These helpers only
 * shape *inputs*; authorization is always enforced server-side in
 * lib/admin/server.ts and again inside the ff_admin_* RPCs.
 */

export const GRANT_TIERS = ["pro", "team"] as const;
export type GrantTier = (typeof GRANT_TIERS)[number];

export const RESTRICTION_KINDS = ["suspended", "banned"] as const;
export type RestrictionKind = (typeof RESTRICTION_KINDS)[number];

export const USER_TIER_FILTERS = ["all", "free", "pro", "team", "developer"] as const;
export const VERIFIED_FILTERS = ["all", "verified", "unverified"] as const;
export const RESTRICTION_FILTERS = ["all", "active", "suspended", "banned", "none"] as const;
export const USER_SORTS = ["newest", "oldest"] as const;
export const ANALYTICS_DAY_OPTIONS = [7, 30, 90] as const;
export type AnalyticsDays = (typeof ANALYTICS_DAY_OPTIONS)[number];

export const MAX_REASON_LENGTH = 500;
export const MAX_DURATION_DAYS = 3650;
export const MAX_FUTURE_EXPIRY_MS = 1000 * 60 * 60 * 24 * 3650;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v.trim());
}

/** Trim + collapse whitespace, cap length. Returns null when blank. */
export function sanitizeReason(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const cleaned = v.replace(/\s+/g, " ").trim().slice(0, MAX_REASON_LENGTH);
  return cleaned.length ? cleaned : null;
}

export function parseGrantTier(v: unknown): GrantTier | null {
  return v === "pro" || v === "team" ? v : null;
}

export function parseRestrictionKind(v: unknown): RestrictionKind | null {
  return v === "suspended" || v === "banned" ? v : null;
}

/** Analytics range: only 7 / 30 / 90 days are supported; omitted = 30. */
export function parseAnalyticsDays(v: unknown): AnalyticsDays | null {
  if (v === undefined || v === null || v === "") return 30;
  const n =
    typeof v === "string" && v.trim() !== ""
      ? Number(v)
      : typeof v === "number"
        ? v
        : NaN;
  return (ANALYTICS_DAY_OPTIONS as readonly number[]).includes(n)
    ? (n as AnalyticsDays)
    : null;
}

/**
 * Duration in whole days (1..3650).
 * undefined = not provided, null = invalid, number = valid.
 */
export function parseDurationDays(v: unknown): number | null | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > MAX_DURATION_DAYS) return null;
  return n;
}

/**
 * Expiry timestamp. undefined = not provided, null = invalid,
 * string = valid future ISO timestamp.
 */
export function parseExpiry(v: unknown, now: Date = new Date()): string | null | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string") return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getTime() <= now.getTime()) return null;
  if (d.getTime() - now.getTime() > MAX_FUTURE_EXPIRY_MS) return null;
  return d.toISOString();
}

/**
 * Resolve a grant's expiry from either a duration or an explicit date.
 * An explicit date wins when both are supplied. Neither = no expiry.
 */
export function resolveGrantExpiry(
  input: { durationDays?: unknown; expiresAt?: unknown },
  now: Date = new Date()
): { expiresAt: string | null } | { error: string } {
  const days = parseDurationDays(input.durationDays);
  if (days === null) return { error: "invalid_duration" };
  const expiry = parseExpiry(input.expiresAt, now);
  if (expiry === null) return { error: "invalid_expiry" };
  if (expiry !== undefined) return { expiresAt: expiry };
  if (days !== undefined) {
    return { expiresAt: new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString() };
  }
  return { expiresAt: null };
}

export interface PageParams {
  page: number;
  pageSize: number;
}

export function parsePageParams(params: {
  page?: string | null;
  pageSize?: string | null;
}): PageParams {
  const pageNum = Number(params.page ?? "1");
  const sizeNum = Number(params.pageSize ?? "20");
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? Math.floor(pageNum) : 1;
  const pageSize = Number.isFinite(sizeNum) ? Math.min(100, Math.max(1, Math.floor(sizeNum))) : 20;
  return { page, pageSize };
}

function pickFilter<T extends readonly string[]>(
  v: string | null | undefined,
  allowed: T,
  fallback: T[number]
): T[number] {
  return allowed.includes(v ?? "") ? (v as T[number]) : fallback;
}

export interface UserListFilters {
  search: string | null;
  tier: string;
  verified: string;
  restriction: string;
  sort: string;
}

export function parseUserListFilters(params: {
  search?: string | null;
  tier?: string | null;
  verified?: string | null;
  restriction?: string | null;
  sort?: string | null;
}): UserListFilters {
  const search = (params.search ?? "").trim().slice(0, 120);
  return {
    search: search.length ? search : null,
    tier: pickFilter(params.tier, USER_TIER_FILTERS, "all"),
    verified: pickFilter(params.verified, VERIFIED_FILTERS, "all"),
    restriction: pickFilter(params.restriction, RESTRICTION_FILTERS, "all"),
    sort: pickFilter(params.sort, USER_SORTS, "newest"),
  };
}

export const ADMIN_MESSAGES: Record<string, string> = {
  unauthorized: "Please sign in.",
  developer_required: "Developer access required.",
  admin_not_configured: "Control Center is not configured.",
  invalid_request: "The request was not valid. Please review the fields and try again.",
  invalid_tier: "Choose Pro or Team for a manual membership grant.",
  invalid_duration: "Duration must be a whole number of days between 1 and 3650.",
  invalid_range: "Choose a range of 7, 30 or 90 days.",
  invalid_expiry: "Expiry must be a future date and time.",
  invalid_restriction_kind: "Choose whether to suspend or ban the account.",
  reason_required: "An internal reason is required for moderation actions.",
  user_not_found: "That user could not be found.",
  protected_developer_account:
    "The Developer account is protected and cannot be modified here.",
  paid_subscription_protected:
    "This user has a genuine paid subscription, which manual grants never overwrite. Revoke or wait for it to end first.",
  no_manual_grant: "This user has no active manually granted membership to revoke.",
  no_active_restriction: "This account has no active suspension or ban to lift.",
  grant_conflict: "A membership change is already in progress for this user. Try again.",
  restriction_conflict: "A moderation change is already in progress for this user. Try again.",
  account_restricted:
    "This account is currently suspended or banned and cannot use protected features.",
  admin_action_failed: "The action could not be completed. Please try again.",
};

export function adminMessage(code: string): string {
  return ADMIN_MESSAGES[code] ?? ADMIN_MESSAGES.admin_action_failed;
}
