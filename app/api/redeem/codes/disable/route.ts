import { NextResponse } from "next/server";
import { requireDeveloper, redeemError, mapRedeemCodeRow, type RedeemCodeRow } from "@/lib/redeem/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/redeem/codes/disable { id } — disable one of the
 * Developer's codes. Idempotent: disabling an already-disabled code
 * returns it unchanged. Scoped to codes the caller created.
 */
export async function POST(req: Request) {
  const ctx = await requireDeveloper();
  if (!ctx.ok) return ctx.response;

  let id: unknown;
  try {
    id = (await req.json())?.id;
  } catch {
    return redeemError("code_not_found", 404);
  }
  if (typeof id !== "string" || !id) return redeemError("code_not_found", 404);

  const { data: existing } = await ctx.admin
    .from("redeem_codes")
    .select("*")
    .eq("id", id)
    .eq("created_by", ctx.userId)
    .maybeSingle();
  if (!existing) return redeemError("code_not_found", 404);

  const row = existing as RedeemCodeRow;
  if (row.disabled_at) {
    return NextResponse.json({ code: mapRedeemCodeRow(row) });
  }

  const { data, error } = await ctx.admin
    .from("redeem_codes")
    .update({ disabled_at: new Date().toISOString() })
    .eq("id", id)
    .eq("created_by", ctx.userId)
    .select("*")
    .maybeSingle();
  if (error || !data) return redeemError("redeem_not_configured", 503);

  return NextResponse.json({ code: mapRedeemCodeRow(data as RedeemCodeRow) });
}
