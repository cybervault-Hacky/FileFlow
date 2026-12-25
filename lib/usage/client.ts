/**
 * Browser client for the usage API (server is source of truth).
 * Every helper fails soft: tools must keep working when the API is
 * unreachable, unconfigured, or the user is a guest. Nothing here throws.
 */
import type { PlanId } from "@/lib/payments/plans";
import type { IdentityTier } from "@/lib/membership/tiers";

export interface UsageStatusInfo {
  plan: PlanId;
  dailyLimit: number | null;
  usedToday: number;
  remaining: number | null;
  exhausted: boolean;
  periodEnd: string | null;
  subscriptionMode: "test" | "live" | null;
  /** Server-computed animated-identity tier (see lib/membership/tiers). */
  identityTier?: IdentityTier;
  entitlementStatus?: string | null;
  /** Active account restriction (Developer Control Center moderation), when restricted. */
  restriction?: { kind: "suspended" | "banned"; reason: string; expiresAt: string | null } | null;
  /** Credit balances for Free users (server-authoritative; absent for paid/offline). */
  credits?: { dailyGranted: number; dailyRemaining: number; bonusBalance: number; nextResetAt: string };
  paymentsMode: "disabled" | "test" | "live";
  resetAt: string;
}

export const USAGE_LIMIT_MESSAGE =
  "You’ve reached today’s free limit. Come back tomorrow, or upgrade to Pro for unlimited conversions.";

async function api(path: string, init?: RequestInit): Promise<{ status: number; data: UsageStatusInfo | null }> {
  try {
    const res = await fetch(path, { credentials: "same-origin", ...init });
    const data = (await res.json().catch(() => null)) as UsageStatusInfo | null;
    return { status: res.status, data };
  } catch {
    return { status: 0, data: null };
  }
}

export async function fetchUsageStatus(): Promise<UsageStatusInfo | null> {
  const { data } = await api("/api/usage");
  return data && typeof data.plan === "string" ? data : null;
}

/** Record one completed operation. Returns updated status, or null on any failure (never throws, never blocks results). */
export async function recordUsage(toolType: string): Promise<UsageStatusInfo | null> {
  const { data } = await api("/api/usage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ toolType }),
  });
  return data && typeof data.plan === "string" ? data : null;
}
