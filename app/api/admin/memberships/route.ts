import { NextResponse } from "next/server";
import { requireControlCenterDeveloper, adminRpcErrorResponse, adminError } from "@/lib/admin/server";
import {
  isUuid,
  parseGrantTier,
  parsePageParams,
  resolveGrantExpiry,
  sanitizeReason,
} from "@/lib/admin/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/memberships — manual grant history (paginated). */
export async function GET(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const url = new URL(request.url);
  const { page, pageSize } = parsePageParams({
    page: url.searchParams.get("page"),
    pageSize: url.searchParams.get("pageSize"),
  });
  const { data, error } = await ctx.admin.rpc("ff_admin_list_grants", {
    p_page: page,
    p_page_size: pageSize,
  });
  if (error) {
    console.error("[admin/memberships:list]", error);
    return adminRpcErrorResponse(error);
  }
  return NextResponse.json(data);
}

/**
 * POST /api/admin/memberships { userId, tier: "pro"|"team",
 *   durationDays?, expiresAt?, reason? }
 * Grants a complimentary manual membership via the atomic
 * ff_admin_grant_membership RPC: refuses while a genuine paid
 * subscription is active (never overwritten, no payment rows ever
 * fabricated), refuses the protected Developer account, and writes
 * the audit-log row in the same transaction.
 */
export async function POST(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return adminError("invalid_request", 400);

  const userId = body.userId;
  if (!isUuid(userId)) return adminError("invalid_request", 400);
  const tier = parseGrantTier(body.tier);
  if (!tier) return adminError("invalid_tier", 400);

  const expiry = resolveGrantExpiry({
    durationDays: body.durationDays,
    expiresAt: body.expiresAt,
  });
  if ("error" in expiry) return adminError(expiry.error, 400);

  const { data, error } = await ctx.admin.rpc("ff_admin_grant_membership", {
    p_actor: ctx.userId,
    p_target: userId,
    p_tier: tier,
    p_expires_at: expiry.expiresAt,
    p_reason: sanitizeReason(body.reason),
  });
  if (error) {
    console.error("[admin/memberships:grant]", error);
    return adminRpcErrorResponse(error);
  }
  return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
}
