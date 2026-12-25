import { NextResponse } from "next/server";
import { requireControlCenterDeveloper, adminRpcErrorResponse, adminError } from "@/lib/admin/server";
import { isUuid, parseRestrictionKind, parseExpiry, sanitizeReason } from "@/lib/admin/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/moderation/restrict { userId, kind: "suspended"|"banned",
 *   expiresAt?, reason (required) }
 * Temporarily suspends or permanently bans an account via the atomic
 * ff_admin_restrict_account RPC. While restricted, protected API
 * operations (usage recording, credits reserve/quote/settle/refund,
 * redeem claims) reject the user with 403 account_restricted. Their
 * data and payment history are preserved; the account is never
 * deleted. The Developer account itself is structurally untargetable.
 */
export async function POST(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return adminError("invalid_request", 400);
  if (!isUuid(body.userId)) return adminError("invalid_request", 400);

  const kind = parseRestrictionKind(body.kind);
  if (!kind) return adminError("invalid_restriction_kind", 400);

  const reason = sanitizeReason(body.reason);
  if (!reason) return adminError("reason_required", 400);

  const expiry = parseExpiry(body.expiresAt);
  if (expiry === null) return adminError("invalid_expiry", 400);
  if (kind === "banned" && expiry !== undefined) return adminError("invalid_expiry", 400);

  const { data, error } = await ctx.admin.rpc("ff_admin_restrict_account", {
    p_actor: ctx.userId,
    p_target: body.userId,
    p_kind: kind,
    p_expires_at: expiry ?? null,
    p_reason: reason,
  });
  if (error) {
    console.error("[admin/moderation:restrict]", error);
    return adminRpcErrorResponse(error);
  }
  return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
}
