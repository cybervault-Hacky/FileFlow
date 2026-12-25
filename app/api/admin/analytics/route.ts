import { NextResponse } from "next/server";
import { requireControlCenterDeveloper, adminRpcErrorResponse, adminError } from "@/lib/admin/server";
import { parseAnalyticsDays } from "@/lib/admin/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/admin/analytics?days=7|30|90 — range-parameterised,
 * genuine daily activity series (operations, registrations, credits
 * consumed, referral rewards), previous-period totals, tool
 * categories and window top tools from ff_admin_analytics().
 * Developer-only; every number is computed live from the database —
 * an empty window returns zeros (the UI shows an empty state),
 * never placeholder data.
 */
export async function GET(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const days = parseAnalyticsDays(new URL(request.url).searchParams.get("days"));
  if (days === null) return adminError("invalid_range", 400);

  const { data, error } = await ctx.admin.rpc("ff_admin_analytics", { p_days: days });
  if (error) {
    console.error("[admin/analytics]", error);
    return adminRpcErrorResponse(error);
  }
  if (!data || typeof data !== "object") return adminError("admin_action_failed", 500);
  return NextResponse.json(data);
}
