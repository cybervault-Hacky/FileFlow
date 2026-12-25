import { NextResponse } from "next/server";
import { requireControlCenterDeveloper, adminRpcErrorResponse, adminError } from "@/lib/admin/server";
import { parsePageParams, parseUserListFilters } from "@/lib/admin/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/admin/users?search=&tier=&verified=&restriction=&sort=&page=&pageSize=
 * Searchable/filterable/paginated user list (ff_admin_users).
 * Resolved tier + source (paid vs manual grant vs developer), email
 * verification, account restriction and last activity are all computed
 * server-side from real rows. Developer-only.
 */
export async function GET(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const url = new URL(request.url);
  const filters = parseUserListFilters({
    search: url.searchParams.get("search"),
    tier: url.searchParams.get("tier"),
    verified: url.searchParams.get("verified"),
    restriction: url.searchParams.get("restriction"),
    sort: url.searchParams.get("sort"),
  });
  const { page, pageSize } = parsePageParams({
    page: url.searchParams.get("page"),
    pageSize: url.searchParams.get("pageSize"),
  });

  const { data, error } = await ctx.admin.rpc("ff_admin_users", {
    p_search: filters.search,
    p_tier: filters.tier,
    p_verified: filters.verified,
    p_restriction: filters.restriction,
    p_sort: filters.sort,
    p_page: page,
    p_page_size: pageSize,
  });
  if (error) {
    console.error("[admin/users]", error);
    return adminRpcErrorResponse(error);
  }
  if (!data || typeof data !== "object") return adminError("admin_action_failed", 500);
  return NextResponse.json(data);
}
