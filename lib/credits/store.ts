/**
 * Server-only credit store. All balance mutations go through the atomic
 * ff_* PL/pgSQL functions (row locks + idempotency keys); this module is
 * the only caller and runs exclusively with the service-role client.
 * Never import from client code.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CostLine } from "./pricing";

export interface CreditStatusData {
  daily_granted: number;
  daily_consumed_today: number;
  daily_remaining: number;
  daily_held: number;
  bonus_balance: number;
  bonus_held: number;
  next_reset_at: string;
  recent_transactions: CreditTransaction[];
}

export interface CreditTransaction {
  id: string;
  bucket: "daily" | "bonus";
  delta: number;
  reason: "consume" | "referral_reward" | "reserve" | "release" | "redeem_code";
  tool_type: string | null;
  created_at: string;
}

export interface ReserveResult {
  reservation_id: string;
  cost: number;
  daily_hold: number;
  bonus_hold: number;
  daily_remaining?: number;
  bonus_balance?: number;
  idempotent?: boolean;
  status?: string;
}

export class CreditError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message || code);
    this.code = code;
  }
}

function rethrow(error: { code?: string; message?: string } | null): void {
  if (!error) return;
  const msg = error.message || "supabase error";
  // PL/pgSQL raises P0001 with our machine-readable messages.
  const known = [
    "insufficient_credits",
    "invalid_cost",
    "reservation_not_found",
    "reservation_not_active",
    "reservation_expired",
    "reservation_consumed",
    "referral_not_found",
  ];
  const code = known.find((k) => msg.includes(k)) || error.code || "credit_error";
  throw new CreditError(code, msg);
}

export function createCreditStore(admin: SupabaseClient) {
  return {
    async status(userId: string): Promise<CreditStatusData> {
      const { data, error } = await admin.rpc("ff_credit_status", { p_user: userId });
      rethrow(error);
      return data as CreditStatusData;
    },
    async reserve(input: {
      userId: string;
      toolType: string;
      cost: number;
      breakdown: CostLine[];
      idempotencyKey: string | null;
    }): Promise<ReserveResult> {
      const { data, error } = await admin.rpc("ff_reserve_credits", {
        p_user: input.userId,
        p_tool: input.toolType,
        p_cost: input.cost,
        p_breakdown: input.breakdown,
        p_key: input.idempotencyKey,
      });
      rethrow(error);
      return data as ReserveResult;
    },
    async settle(reservationId: string, userId: string): Promise<{ status: string; duplicate?: boolean; cost?: number }> {
      const { data, error } = await admin.rpc("ff_settle_reservation", {
        p_reservation: reservationId,
        p_user: userId,
      });
      rethrow(error);
      return data as { status: string; duplicate?: boolean; cost?: number };
    },
    async refund(reservationId: string, userId: string): Promise<{ status: string; duplicate?: boolean }> {
      const { data, error } = await admin.rpc("ff_refund_reservation", {
        p_reservation: reservationId,
        p_user: userId,
      });
      rethrow(error);
      return data as { status: string; duplicate?: boolean };
    },
    async grantReferralReward(referralId: string): Promise<{ granted: boolean; duplicate?: boolean; credits: number }> {
      const { data, error } = await admin.rpc("ff_grant_referral_reward", {
        p_referral: referralId,
      });
      rethrow(error);
      return data as { granted: boolean; duplicate?: boolean; credits: number };
    },
  };
}

export type CreditStore = ReturnType<typeof createCreditStore>;
