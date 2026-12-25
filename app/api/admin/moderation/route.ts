import { NextResponse } from "next/server";
import { requireControlCenterDeveloper, adminRpcErrorResponse } from "@/lib/admin/server";
import { parsePageParams } from "@/lib/admin/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/moderation — currently restricted accounts (paginated)
 *  plus the most recent restriction events. Developer-only. */
export async function GET(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const url = new URL(request.url);
  const { page, pageSize } = parsePageParams({
    page: url.searchParams.get("page"),
    pageSize: url.searchParams.get("pageSize"),
  });
  const { data, error } = await ctx.admin.rpc("ff_admin_list_restrictions", {
    p_page: page,
    p_page_size: pageSize,
  });
  if (error) {
    console.error("[admin/moderation:list]", error);
    return adminRpcErrorResponse(error);
  }
  return NextResponse.json(data);
}
