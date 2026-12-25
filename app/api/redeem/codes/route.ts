import { NextResponse } from "next/server";
import { requireDeveloper, redeemError, mapRedeemCodeRow, type RedeemCodeRow } from "@/lib/redeem/server";
import {
  normalizeCode,
  isValidCodeFormat,
  generateCode,
  parseCreditsInput,
  parseMaxUsesInput,
  parseDaysInput,
  parseRewardTypeInput,
} from "@/lib/redeem/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/redeem/codes — list codes created by the Developer. */
export async function GET() {
  const ctx = await requireDeveloper();
  if (!ctx.ok) return ctx.response;

  const { data, error } = await ctx.admin
    .from("redeem_codes")
    .select("*")
    .eq("created_by", ctx.userId)
    .order("created_at", { ascending: false });
  if (error) return redeemError("redeem_not_configured", 503);

  return NextResponse.json({
    codes: ((data ?? []) as RedeemCodeRow[]).map(mapRedeemCodeRow),
  });
}

/**
 * POST /api/redeem/codes — create a redeem code (Developer only).
 * Body: { code?, rewardType?: "credits" | "pro_days", credits?,
 * days?, maxUses?, expiresAt? } — credits for a credit code, days
 * (1..365) for a Pro-days code. Omit `code` to
 * auto-generate a secure unique one. Custom codes are validated
 * against both the redeem_codes table and existing friend referral
 * codes so the two namespaces can never collide at claim time.
 */
export async function POST(req: Request) {
  const ctx = await requireDeveloper();
  if (!ctx.ok) return ctx.response;
  const { admin, userId } = ctx;

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return redeemError("invalid_code", 400);
  }

  const rewardType = parseRewardTypeInput(body.rewardType);
  if (rewardType === null) return redeemError("invalid_reward_type", 400);

  let credits = 0;
  let days: number | null = null;
  if (rewardType === "pro_days") {
    days = parseDaysInput(body.days);
    if (days === null) return redeemError("invalid_days", 400);
  } else {
    const parsedCredits = parseCreditsInput(body.credits);
    if (parsedCredits === null) return redeemError("invalid_credits", 400);
    credits = parsedCredits;
  }

  const maxUses =
    body.maxUses === undefined || body.maxUses === null || body.maxUses === ""
      ? 1
      : parseMaxUsesInput(body.maxUses);
  if (maxUses === null) return redeemError("invalid_max_uses", 400);

  let expiresAt: string | null = null;
  if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== "") {
    const ts = typeof body.expiresAt === "string" ? Date.parse(body.expiresAt) : NaN;
    if (!Number.isFinite(ts) || ts <= Date.now()) return redeemError("invalid_expiry", 400);
    expiresAt = new Date(ts).toISOString();
  }

  const collisionWithReferral = async (candidate: string): Promise<boolean> => {
    const { data } = await admin
      .from("profiles")
      .select("id")
      .eq("referral_code", candidate)
      .maybeSingle();
    return Boolean(data);
  };
  const collisionWithCode = async (candidate: string): Promise<boolean> => {
    const { data } = await admin
      .from("redeem_codes")
      .select("id")
      .eq("code", candidate)
      .maybeSingle();
    return Boolean(data);
  };

  let code = normalizeCode(body.code);
  if (code) {
    if (!isValidCodeFormat(code)) return redeemError("invalid_code_format", 400);
    if (await collisionWithCode(code)) return redeemError("code_exists", 409);
    if (await collisionWithReferral(code)) return redeemError("code_conflicts_with_referral", 409);
  } else {
    code = generateCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!(await collisionWithCode(code)) && !(await collisionWithReferral(code))) break;
      code = generateCode();
    }
  }

  const { data, error } = await admin
    .from("redeem_codes")
    .insert({
      code,
      credits,
      reward_type: rewardType,
      reward_days: days,
      max_uses: maxUses,
      expires_at: expiresAt,
      created_by: userId,
    })
    .select("*")
    .maybeSingle();
  if (error || !data) {
    if ((error as { code?: string } | null)?.code === "23505") {
      return redeemError("code_exists", 409);
    }
    return redeemError("redeem_not_configured", 503);
  }

  return NextResponse.json({ code: mapRedeemCodeRow(data as RedeemCodeRow) }, { status: 201 });
}
