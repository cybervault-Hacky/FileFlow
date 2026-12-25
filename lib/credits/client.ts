/**
 * Browser client for the credit APIs. Every helper fails soft (returns
 * null / offline) so a network hiccup can never break the local tools —
 * the same fail-open philosophy as the legacy usage gate. The server is
 * authoritative whenever it is reachable.
 */
import type { CostLine, WorkloadInput } from "./pricing";

export interface CreditQuote {
  unlimited: boolean;
  guest?: boolean;
  cost: number;
  breakdown: CostLine[];
  dailyRemaining: number | null;
  bonusBalance: number | null;
  insufficient: boolean;
}

export interface CreditStatusInfo {
  dailyGranted: number;
  dailyConsumedToday: number;
  dailyRemaining: number;
  bonusBalance: number;
  nextResetAt: string;
  recentTransactions: Array<{
    id: string;
    bucket: "daily" | "bonus";
    delta: number;
    reason: string;
    tool_type: string | null;
    created_at: string;
  }>;
}

async function postJson<T>(path: string, body: unknown): Promise<{ status: number; data: T | null }> {
  try {
    const res = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as T | null;
    return { status: res.status, data };
  } catch {
    return { status: 0, data: null };
  }
}

export async function fetchCreditQuote(workload: WorkloadInput): Promise<CreditQuote | null> {
  const { data } = await postJson<CreditQuote>("/api/credits/quote", { workload });
  return data && typeof data.cost === "number" ? data : null;
}

export async function reserveCredits(
  workload: WorkloadInput,
  idempotencyKey: string
): Promise<{ reservationId: string; cost: number } | null> {
  const { data } = await postJson<{ reservationId?: string; cost?: number; unlimited?: boolean }>(
    "/api/credits/reserve",
    { workload, idempotencyKey }
  );
  if (!data?.reservationId) return null;
  return { reservationId: data.reservationId, cost: data.cost ?? 0 };
}

export async function settleCredits(reservationId: string): Promise<boolean> {
  const { status } = await postJson("/api/credits/settle", { reservationId });
  return status >= 200 && status < 300;
}

export async function refundCredits(reservationId: string): Promise<void> {
  await postJson("/api/credits/refund", { reservationId });
}

export async function fetchCreditStatus(): Promise<CreditStatusInfo | null> {
  try {
    const res = await fetch("/api/credits/status", { credentials: "same-origin" });
    const data = (await res.json().catch(() => null)) as CreditStatusInfo | null;
    return data && typeof data.dailyRemaining === "number" ? data : null;
  } catch {
    return null;
  }
}

export interface ReferralMe {
  code: string;
  signupPath: string;
  totalEarned: number;
  completedCount: number;
  pendingCount: number;
  waitingVerificationCount: number;
  waitingOperationCount: number;
  invitedCount: number;
}

export async function fetchMyReferral(): Promise<ReferralMe | null> {
  try {
    const res = await fetch("/api/referrals/me", { credentials: "same-origin" });
    const data = (await res.json().catch(() => null)) as ReferralMe | null;
    return data && typeof data.code === "string" ? data : null;
  } catch {
    return null;
  }
}
