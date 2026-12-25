/**
 * Private-sharing policy: expiry windows and recipient download limits.
 * Pure + client-safe — the server re-validates every value it receives
 * and stores only a scrypt hash of any share password (see
 * share-security.ts), never the password itself.
 */

export const SHARE_EXPIRY_OPTIONS = [
  { hours: 1, label: "1 hour" },
  { hours: 24, label: "24 hours" },
  { hours: 24 * 7, label: "7 days" },
  { hours: 24 * 30, label: "30 days (default)" },
] as const;

export const SHARE_EXPIRY_HOURS = SHARE_EXPIRY_OPTIONS.map((o) => o.hours);
export const DEFAULT_SHARE_EXPIRY_HOURS = 24 * 30;
export const MAX_SHARE_DOWNLOADS = 1000;
export const MIN_SHARE_PASSWORD_LENGTH = 6;
export const MAX_SHARE_PASSWORD_LENGTH = 128;

export interface ShareControlInput {
  expiresInHours?: unknown;
  maxDownloads?: unknown;
  password?: unknown;
}

export interface ShareControls {
  expiresAt: string;
  maxDownloads: number | null;
  password: string | null;
}

export function expiryDateForHours(hours: number, now: Date = new Date()): string {
  return new Date(now.getTime() + hours * 3600_000).toISOString();
}

/**
 * Parse + validate sender-chosen controls from a request. Returns either
 * normalized controls or a human-readable error string.
 */
export function parseShareControls(
  input: ShareControlInput,
  now: Date = new Date()
): ShareControls | string {
  let hours = DEFAULT_SHARE_EXPIRY_HOURS;
  if (input.expiresInHours !== undefined && input.expiresInHours !== null && input.expiresInHours !== "") {
    const n = Number(input.expiresInHours);
    if (!Number.isFinite(n) || !SHARE_EXPIRY_HOURS.includes(n as (typeof SHARE_EXPIRY_HOURS)[number])) {
      return "Choose an expiry of 1 hour, 24 hours, 7 days or 30 days.";
    }
    hours = n;
  }

  let maxDownloads: number | null = null;
  if (input.maxDownloads !== undefined && input.maxDownloads !== null && input.maxDownloads !== "") {
    const n = Number(input.maxDownloads);
    if (!Number.isInteger(n) || n < 1 || n > MAX_SHARE_DOWNLOADS) {
      return `Download limit must be a whole number between 1 and ${MAX_SHARE_DOWNLOADS}, or left blank for unlimited.`;
    }
    maxDownloads = n;
  }

  let password: string | null = null;
  if (input.password !== undefined && input.password !== null && input.password !== "") {
    if (typeof input.password !== "string") return "The share password must be text.";
    if (input.password.length < MIN_SHARE_PASSWORD_LENGTH) {
      return `Share passwords need at least ${MIN_SHARE_PASSWORD_LENGTH} characters.`;
    }
    if (input.password.length > MAX_SHARE_PASSWORD_LENGTH) {
      return `Share passwords can be at most ${MAX_SHARE_PASSWORD_LENGTH} characters.`;
    }
    password = input.password;
  }

  return { expiresAt: expiryDateForHours(hours, now), maxDownloads, password };
}

export type ShareEffectiveStatus = "active" | "uploading" | "revoked" | "expired" | "limit_reached";

export function effectiveShareStatus(row: {
  status: string;
  expires_at?: string | null;
  download_count?: number | null;
  max_downloads?: number | null;
}, now: Date = new Date()): ShareEffectiveStatus {
  if (row.status === "revoked") return "revoked";
  if (row.status === "expired") return "expired";
  if (row.expires_at && new Date(row.expires_at).getTime() <= now.getTime()) return "expired";
  if (row.status === "uploading") return "uploading";
  if (
    row.max_downloads != null &&
    Number(row.download_count ?? 0) >= Number(row.max_downloads)
  ) {
    return "limit_reached";
  }
  return "active";
}


/**
 * Password-attempt throttling (server-enforced in the download route):
 * after PASSWORD_MAX_FAILED_ATTEMPTS failures the share's password is
 * locked for PASSWORD_LOCK_MINUTES and the counter resets, so a legit
 * recipient gets a fresh set of attempts once the lock lapses.
 */
export const PASSWORD_MAX_FAILED_ATTEMPTS = 5;
export const PASSWORD_LOCK_MINUTES = 15;

export function passwordLockActive(
  lockedUntil: string | null | undefined,
  now: Date = new Date()
): boolean {
  return Boolean(lockedUntil && new Date(lockedUntil).getTime() > now.getTime());
}

export function passwordRetryAfterMinutes(
  lockedUntil: string | null | undefined,
  now: Date = new Date()
): number {
  if (!lockedUntil) return 0;
  const ms = new Date(lockedUntil).getTime() - now.getTime();
  return ms > 0 ? Math.ceil(ms / 60000) : 0;
}

/** Failure-bookkeeping for one wrong password attempt. */
export function nextPasswordFailureState(
  currentAttempts: number | null | undefined,
  now: Date = new Date()
): { failedAttempts: number; lockedUntil: string | null } {
  const next = Math.max(0, Math.floor(Number(currentAttempts ?? 0) || 0)) + 1;
  if (next >= PASSWORD_MAX_FAILED_ATTEMPTS) {
    return {
      failedAttempts: 0,
      lockedUntil: new Date(now.getTime() + PASSWORD_LOCK_MINUTES * 60000).toISOString(),
    };
  }
  return { failedAttempts: next, lockedUntil: null };
}
