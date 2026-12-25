import { NextResponse } from "next/server";
import { requireControlCenterDeveloper, adminRpcErrorResponse, adminError } from "@/lib/admin/server";
import { isUuid, sanitizeReason } from "@/lib/admin/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/memberships/revoke { userId, reason? }
 * Revokes a manually granted membership (the user returns to their
 * eligible default — Free, unless a genuine paid subscription is
 * active, which this endpoint never touches). Audited atomically.
 */
export async function POST(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return adminError("invalid_request", 400);
  if (!isUuid(body.userId)) return adminError("invalid_request", 400);

  const { data, error } = await ctx.admin.rpc("ff_admin_revoke_membership", {
    p_actor: ctx.userId,
    p_target: body.userId,
    p_reason: sanitizeReason(body.reason),
  });
  if (error) {
    console.error("[admin/memberships:revoke]", error);
    return adminRpcErrorResponse(error);
  }
  return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
}
