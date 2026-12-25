import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { redeemError } from "@/lib/redeem/server";
import { getActiveRestriction } from "@/lib/admin/server";
import {
  normalizeCode,
  REFERRAL_INVITEE_CREDITS,
  REFERRAL_INVITER_CREDITS,
} from "@/lib/redeem/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** In-memory per-user attempt limit (10/minute). Instance-local best
 *  effort on serverless — the signed-in + verified-email gates and the
 *  database uniqueness constraints are the primary protections
 *  (same pattern as friend search). */
const hits = new Map<string, number[]>();
function overLimit(userId: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const list = (hits.get(userId) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(userId, list);
  return list.length > 10;
}

const RPC_ERROR_STATUS: Record<string, number> = {
  invalid_code: 400,
  code_disabled: 400,
  code_expired: 400,
  code_exhausted: 400,
  self_referral: 400,
  cannot_redeem_own_code: 403,
  already_redeemed: 409,
  paid_subscription_active: 409,
};

function failFromRpc(error: { message?: string } | null) {
  const msg = error?.message ?? "";
  const code = Object.keys(RPC_ERROR_STATUS).find((k) => msg.includes(k));
  return redeemError(code ?? "invalid_code", code ? RPC_ERROR_STATUS[code] : 400);
}

/**
 * POST /api/redeem/claim { code }
 * One input accepts both Developer-created redeem codes and friend
 * invitation (referral) codes. Developer codes resolve first (their
 * format is validated against existing referral codes at creation, so
 * the two namespaces can never collide). Every credit movement happens
 * inside the atomic ff_redeem_* RPCs — the client can never influence
 * amounts, and duplicate/concurrent claims settle exactly once.
 */
export async function POST(req: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return redeemError("redeem_not_configured", 503);
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return redeemError("unauthorized", 401);
  if (overLimit(user.id)) return redeemError("rate_limited", 429);

  const admin = getSupabaseAdminClient();
  if (!admin) return redeemError("redeem_not_configured", 503);

  const restriction = await getActiveRestriction(admin, user.id);
  if (restriction) return redeemError("account_restricted", 403);

  let rawCode: unknown;
  try {
    rawCode = (await req.json())?.code;
  } catch {
    return redeemError("invalid_code", 400);
  }
  const code = normalizeCode(rawCode);
  if (!code) return redeemError("invalid_code", 400);

  /* Email verification is mandatory for every redemption (anti-farming),
     checked server-side against the Auth record — never client state. */
  let verified = false;
  try {
    const { data } = await admin.auth.admin.getUserById(user.id);
    verified = Boolean(data.user?.email_confirmed_at);
  } catch {
    verified = false;
  }
  if (!verified) return redeemError("email_not_verified", 403);

  /* Developer-created code? */
  const { data: devCode } = await admin
    .from("redeem_codes")
    .select("id")
    .eq("code", code)
    .maybeSingle();
  if (devCode) {
    const { data, error } = await admin.rpc("ff_redeem_code", {
      p_user: user.id,
      p_code: code,
    });
    if (error) return failFromRpc(error);
    const result = data as {
      credits?: number;
      reward_type?: string;
      days?: number;
      tier?: string;
      expires_at?: string | null;
    } | null;
    return NextResponse.json({
      ok: true,
      kind: "developer_code",
      credits: result?.credits ?? null,
      rewardType: result?.reward_type ?? "credits",
      days: result?.days ?? null,
      tier: result?.tier ?? null,
      expiresAt: result?.expires_at ?? null,
    });
  }

  /* Friend invitation code? A user can be attributed exactly once —
     distinguish "this same code again" from "already attributed". */
  const { data: existing } = await admin
    .from("referrals")
    .select("referral_code")
    .eq("invited_id", user.id)
    .maybeSingle();
  if (existing) {
    const existingCode = (existing as { referral_code?: string }).referral_code;
    return redeemError(existingCode === code ? "already_redeemed" : "referral_already_applied", 409);
  }

  const { data: referrer } = await admin
    .from("profiles")
    .select("id")
    .eq("referral_code", code)
    .maybeSingle();
  if (!referrer) return redeemError("invalid_code", 400);
  const inviterId = (referrer as { id: string }).id;
  if (inviterId === user.id) return redeemError("self_referral", 400);

  const { error } = await admin.rpc("ff_redeem_referral_code", {
    p_user: user.id,
    p_inviter: inviterId,
    p_code: code,
  });
  if (error) return failFromRpc(error);

  return NextResponse.json({
    ok: true,
    kind: "referral",
    credits: REFERRAL_INVITEE_CREDITS,
    inviterCredits: REFERRAL_INVITER_CREDITS,
  });
}
