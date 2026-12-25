import { NextResponse } from "next/server";
import { requireControlCenterDeveloper, adminRpcErrorResponse } from "@/lib/admin/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/admin/overview — genuine platform statistics, computed
 * live from auth.users / profiles / plan_entitlements / usage_records
 * / credit_ledger / referrals by ff_admin_stats(). Developer-only.
 */
export async function GET() {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const { data, error } = await ctx.admin.rpc("ff_admin_stats");
  if (error) {
    console.error("[admin/overview]", error);
    return adminRpcErrorResponse(error);
  }
  return NextResponse.json(data);
}
