/**
 * Server-only helpers for the redeem-code API routes: session +
 * Developer-tier enforcement (via the shared resolveIdentityTier —
 * never a frontend or email-only check) and redeem-code row mapping.
 * Never import from client code.
 */
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveIdentityTier } from "@/lib/membership/resolve";
import { REDEEM_MESSAGES, type RedeemRewardType } from "./validate";

export function redeemError(code: string, status: number) {
  return NextResponse.json(
    {
      ok: false,
      code,
      message: REDEEM_MESSAGES[code] ?? "Something went wrong. Please try again.",
    },
    { status }
  );
}

export type RedeemCodeRow = {
  id: string;
  code: string;
  credits: number;
  reward_type?: string | null;
  reward_days?: number | null;
  max_uses: number;
  uses_count: number;
  expires_at: string | null;
  disabled_at: string | null;
  created_by: string;
  created_at: string;
};

export type RedeemCodeStatus = "active" | "disabled" | "expired" | "exhausted";

export function mapRedeemCodeRow(row: RedeemCodeRow) {
  const now = Date.now();
  const status: RedeemCodeStatus = row.disabled_at
    ? "disabled"
    : row.expires_at && new Date(row.expires_at).getTime() <= now
      ? "expired"
      : row.uses_count >= row.max_uses
        ? "exhausted"
        : "active";
  const rewardType: RedeemRewardType =
    row.reward_type === "pro_days" ? "pro_days" : "credits";
  return {
    id: row.id,
    code: row.code,
    credits: row.credits,
    rewardType,
    days: rewardType === "pro_days" ? (row.reward_days ?? null) : null,
    maxUses: row.max_uses,
    usesCount: row.uses_count,
    remainingUses: Math.max(0, row.max_uses - row.uses_count),
    expiresAt: row.expires_at,
    disabledAt: row.disabled_at,
    createdAt: row.created_at,
    status,
  };
}

export type DeveloperContext =
  | { ok: true; admin: SupabaseClient; userId: string }
  | { ok: false; response: NextResponse };

/**
 * Gate for code-management routes: requires a signed-in session whose
 * server-resolved identity tier is Developer. Fails closed (503 when
 * the service-role client is unavailable, 403 for everyone else).
 */
export async function requireDeveloper(): Promise<DeveloperContext> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, response: redeemError("redeem_not_configured", 503) };
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { ok: false, response: redeemError("unauthorized", 401) };

  const admin = getSupabaseAdminClient();
  if (!admin) return { ok: false, response: redeemError("redeem_not_configured", 503) };

  const tier = await resolveIdentityTier(admin, user.id, user.email);
  if (tier !== "developer") return { ok: false, response: redeemError("developer_required", 403) };

  return { ok: true, admin, userId: user.id };
}
