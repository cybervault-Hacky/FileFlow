import { NextResponse } from "next/server";
import { requireControlCenterDeveloper, adminError } from "@/lib/admin/server";
import { isUuid, parsePageParams } from "@/lib/admin/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AUDIT_ACTIONS = [
  "membership_grant",
  "membership_revoke",
  "account_suspend",
  "account_ban",
  "account_unsuspend",
  "account_unban",
] as const;

type AuditRow = {
  id: string;
  actor_id: string;
  actor_email: string;
  target_user_id: string | null;
  target_email: string | null;
  action: string;
  previous_state: unknown;
  new_state: unknown;
  reason: string | null;
  created_at: string;
};

/**
 * GET /api/admin/audit-logs?page=&pageSize=&action=&targetUserId=
 * Server-generated, append-only audit trail of every privileged
 * Developer action. Read-only here; rows are written exclusively by
 * the ff_admin_* mutation RPCs inside the same transaction as the
 * change they describe, so the log can never diverge from reality.
 */
export async function GET(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const url = new URL(request.url);
  const { page, pageSize } = parsePageParams({
    page: url.searchParams.get("page"),
    pageSize: url.searchParams.get("pageSize"),
  });
  const actionParam = url.searchParams.get("action");
  const action = AUDIT_ACTIONS.includes(actionParam as (typeof AUDIT_ACTIONS)[number])
    ? actionParam
    : null;
  const targetUserId = url.searchParams.get("targetUserId");
  const target = isUuid(targetUserId) ? targetUserId : null;
  if (targetUserId && !target) return adminError("invalid_request", 400);

  let query = ctx.admin
    .from("admin_audit_logs")
    .select(
      "id, actor_id, actor_email, target_user_id, target_email, action, previous_state, new_state, reason, created_at",
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);
  if (action) query = query.eq("action", action);
  if (target) query = query.eq("target_user_id", target);

  const { data, error, count } = await query;
  if (error) {
    console.error("[admin/audit-logs]", error);
    return adminError("admin_action_failed", 500);
  }
  const rows = ((data ?? []) as AuditRow[]).map((r) => ({
    id: r.id,
    actorId: r.actor_id,
    actorEmail: r.actor_email,
    targetUserId: r.target_user_id,
    targetEmail: r.target_email,
    action: r.action,
    previousState: r.previous_state,
    newState: r.new_state,
    reason: r.reason,
    createdAt: r.created_at,
  }));
  const total = count ?? rows.length;
  return NextResponse.json({
    rows,
    total,
    page,
    page_size: pageSize,
    total_pages: total === 0 ? 0 : Math.ceil(total / pageSize),
  });
}
