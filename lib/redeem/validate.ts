/**
 * Shared redeem-code constants + pure validation helpers.
 * Used by the API routes (authoritative) and the Settings UI (instant
 * feedback). Pure and dependency-free so scripts/test-redeem.cjs can
 * exercise it directly. The redeem_codes migration RPCs re-enforce
 * every rule that matters (limits, expiry, uniqueness, atomicity)
 * inside the database — these helpers never replace those checks.
 *
 * A Developer code carries a server-side reward_type:
 *   - "credits":  awards `credits` bonus credits (never expire).
 *   - "pro_days": awards `days` days of genuine Pro membership
 *     (a manual grant with an expiry, resolved server-side; exactly
 *     the stored number of days, never a frontend constant).
 * Amounts always come from the database row / RPC response — the
 * client never dictates what a claimed code grants.
 */

export const REFERRAL_INVITEE_CREDITS = 20;
export const REFERRAL_INVITER_CREDITS = 40;

export const MIN_CREDITS = 1;
export const MAX_CREDITS = 100000;
export const MIN_USES = 1;
export const MAX_USES = 1000000;
export const MIN_PRO_DAYS = 1;
export const MAX_PRO_DAYS = 365;

/** Developer codes: 6–32 chars, letters/digits/hyphen/underscore, starting alphanumeric. */
export const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{5,31}$/;

/** Paste-friendly normalization: trim, drop internal whitespace (codes never contain spaces), uppercase. */
export function normalizeCode(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, "").toUpperCase();
}

export function isValidCodeFormat(code: string): boolean {
  return CODE_PATTERN.test(code);
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 symbols, no 0/O/1/I confusion

/** Cryptographically random code. 256 is a multiple of 32, so byte % 32 is unbiased. */
export function generateCode(length = 10): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function parseBoundedInt(v: unknown, min: number, max: number): number | null {
  const n =
    typeof v === "number"
      ? v
      : typeof v === "string" && v.trim() !== ""
        ? Number(v)
        : NaN;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export const parseCreditsInput = (v: unknown): number | null =>
  parseBoundedInt(v, MIN_CREDITS, MAX_CREDITS);

export const parseMaxUsesInput = (v: unknown): number | null =>
  parseBoundedInt(v, MIN_USES, MAX_USES);

export const parseDaysInput = (v: unknown): number | null =>
  parseBoundedInt(v, MIN_PRO_DAYS, MAX_PRO_DAYS);

export type RedeemRewardType = "credits" | "pro_days";

/**
 * Parse a reward-type field: omitted/blank defaults to "credits" for
 * backward compatibility with existing creation payloads; anything
 * else must be exactly "credits" or "pro_days".
 */
export function parseRewardTypeInput(v: unknown): RedeemRewardType | null {
  if (v === undefined || v === null || v === "") return "credits";
  if (v === "credits" || v === "pro_days") return v;
  return null;
}

/** Machine-readable error codes shared by the API routes and the UI copy. */
export const REDEEM_MESSAGES: Record<string, string> = {
  invalid_code: "That code isn't valid. Check for typos, or ask the sender to resend it.",
  code_disabled: "This code has been disabled and can no longer be redeemed.",
  code_expired: "This code has expired.",
  code_exhausted: "This code has already been redeemed the maximum number of times.",
  already_redeemed: "You've already redeemed this code.",
  referral_already_applied: "An invitation code has already been applied to your account.",
  self_referral: "You can't redeem your own invitation code.",
  cannot_redeem_own_code: "You created this code, so you can't redeem it yourself.",
  paid_subscription_active:
    "You already have an active paid subscription, so this code wasn't redeemed and Pro days weren't added. Your subscription is untouched — the code can still be redeemed after it ends.",
  email_not_verified:
    "Verify your email address before redeeming codes — check your inbox for the confirmation link.",
  unauthorized: "Sign in to redeem a code.",
  developer_required: "Only the Developer account can manage redeem codes.",
  account_restricted: "This account is currently suspended or banned and cannot redeem codes.",
  invalid_credits: "Credits must be a whole number between 1 and 100,000.",
  invalid_days: "Pro days must be a whole number between 1 and 365.",
  invalid_reward_type: "Reward type must be credits or Pro days.",
  invalid_max_uses: "Maximum uses must be a whole number between 1 and 1,000,000.",
  invalid_expiry: "Expiry must be a future date and time, or left blank for no expiry.",
  invalid_code_format:
    "Codes must be 6–32 characters using letters, numbers, hyphens or underscores, starting with a letter or number.",
  code_exists: "That code already exists. Choose a different one.",
  code_conflicts_with_referral:
    "That matches an existing friend invitation code — choose a different one.",
  code_not_found: "That code could not be found.",
  rate_limited: "Too many attempts — wait a moment and try again.",
  redeem_not_configured: "Redeem codes aren't available right now. Please try again later.",
};

export type RedeemErrorCode = keyof typeof REDEEM_MESSAGES;
