import { NextResponse } from "next/server";
import { requireControlCenterDeveloper, adminRpcErrorResponse, adminError } from "@/lib/admin/server";
import { isUuid, sanitizeReason } from "@/lib/admin/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/moderation/lift { userId, reason? }
 * Lifts an active suspension/ban (unsuspend/unban) via the atomic
 * ff_admin_lift_restriction RPC; the restriction row is stamped, not
 * deleted, so moderation history is preserved and audited.
 */
export async function POST(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return adminError("invalid_request", 400);
  if (!isUuid(body.userId)) return adminError("invalid_request", 400);

  const { data, error } = await ctx.admin.rpc("ff_admin_lift_restriction", {
    p_actor: ctx.userId,
    p_target: body.userId,
    p_reason: sanitizeReason(body.reason),
  });
  if (error) {
    console.error("[admin/moderation:lift]", error);
    return adminRpcErrorResponse(error);
  }
  return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
}
