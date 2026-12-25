import { NextResponse } from "next/server";
import { requireControlCenterDeveloper, adminRpcErrorResponse, adminError } from "@/lib/admin/server";
import { isUuid } from "@/lib/admin/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/admin/users/[id] — detailed management profile for one
 * user (ff_admin_user_detail): account, membership + entitlement
 * source, credits, usage, referrals, grant/restriction history and
 * audit history. Never includes passwords, auth secrets, private
 * messages or file contents — none of those are read here.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const { id } = await params;
  if (!isUuid(id)) return adminError("invalid_request", 400);

  const { data, error } = await ctx.admin.rpc("ff_admin_user_detail", { p_target: id });
  if (error) {
    console.error("[admin/users/detail]", error);
    return adminRpcErrorResponse(error);
  }
  if (!data) return adminError("user_not_found", 404);
  return NextResponse.json(data);
}
