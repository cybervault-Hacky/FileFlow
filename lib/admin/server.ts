/**
 * Server-only helpers for the Developer Control Center API routes.
 *
 * Authorization (highest priority): every /api/admin/* route calls
 * requireControlCenterDeveloper(), which re-verifies the caller from
 * the real Auth session — never from client-supplied email, role or
 * tier values. Developer status comes from the existing trusted
 * resolver (lib/membership/resolve.ts): the Auth-verified session
 * email fast-path AND/OR the service-role-only `developer_accounts`
 * table. The ff_admin_* RPCs re-verify the same rule inside SQL, and
 * structurally refuse to target the Developer account itself.
 *
 * All mutations go through those RPCs, which write the audit-log row
 * in the same transaction. Never import from client code.
 */
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { isDeveloperUser } from "@/lib/membership/resolve";
import { adminMessage } from "./validate";

export function adminError(code: string, status: number, message?: string) {
  return NextResponse.json(
    { ok: false, code, message: message ?? adminMessage(code) },
    { status }
  );
}

export type ControlCenterContext =
  | { ok: true; admin: SupabaseClient; userId: string; email: string }
  | { ok: false; response: NextResponse };

/**
 * Gate for every Control Center route. Fails closed: 503 when the
 * service-role client is unavailable, 401 without a session, 403 for
 * every server-verified non-Developer account (Free/Pro/Team alike).
 */
export async function requireControlCenterDeveloper(): Promise<ControlCenterContext> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, response: adminError("admin_not_configured", 503) };
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { ok: false, response: adminError("unauthorized", 401) };

  const admin = getSupabaseAdminClient();
  if (!admin) return { ok: false, response: adminError("admin_not_configured", 503) };

  const isDev = await isDeveloperUser(admin, user.id, user.email);
  if (!isDev) return { ok: false, response: adminError("developer_required", 403) };

  return { ok: true, admin, userId: user.id, email: user.email ?? "" };
}

const RPC_ERROR_STATUS: Record<string, number> = {
  developer_required: 403,
  protected_developer_account: 403,
  user_not_found: 404,
  invalid_tier: 400,
  invalid_duration: 400,
  invalid_expiry: 400,
  invalid_restriction_kind: 400,
  reason_required: 400,
  paid_subscription_protected: 409,
  no_manual_grant: 409,
  no_active_restriction: 409,
  grant_conflict: 409,
  restriction_conflict: 409,
};

/** Map a PL/pgSQL P0001 message (our machine-readable codes) to HTTP. */
export function adminRpcErrorResponse(error: { message?: string } | null): NextResponse {
  const msg = error?.message ?? "";
  const code = Object.keys(RPC_ERROR_STATUS).find((k) => msg.includes(k));
  return adminError(code ?? "admin_action_failed", code ? RPC_ERROR_STATUS[code] : 500);
}

// ------------------------------------------------------------- restrictions

export interface ActiveRestriction {
  id: string;
  kind: "suspended" | "banned";
  reason: string;
  expiresAt: string | null;
  createdAt: string;
}

type RestrictionRow = {
  id: string;
  kind: string;
  reason: string;
  expires_at: string | null;
  created_at: string;
};

/**
 * The user's currently enforceable restriction, if any. Expiry is
 * evaluated at read time, so an elapsed suspension lifts itself.
 * Fails open ONLY on database errors (a moderation-table outage must
 * not lock out the whole platform); the Developer is never targetable
 * by construction, so this never restricts the admin account.
 */
export async function getActiveRestriction(
  admin: SupabaseClient,
  userId: string
): Promise<ActiveRestriction | null> {
  try {
    const { data, error } = await admin
      .from("account_restrictions")
      .select("id, kind, reason, expires_at, created_at")
      .eq("user_id", userId)
      .is("lifted_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as RestrictionRow;
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return null;
    return {
      id: row.id,
      kind: row.kind === "banned" ? "banned" : "suspended",
      reason: row.reason,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    };
  } catch {
    return null;
  }
}

/** 403 response for restricted accounts, or null when unrestricted. */
export function restrictionBlockedResponse(
  restriction: ActiveRestriction | null
): NextResponse | null {
  if (!restriction) return null;
  return NextResponse.json(
    {
      ok: false,
      code: "account_restricted",
      message: adminMessage("account_restricted"),
      restriction: {
        kind: restriction.kind,
        reason: restriction.reason,
        expiresAt: restriction.expiresAt,
        createdAt: restriction.createdAt,
      },
    },
    { status: 403 }
  );
}

// ------------------------------------------------------------- manual grants

/**
 * The user's active manually granted tier ('pro' | 'team'), or null.
 * Paid subscriptions are checked by callers first (they always win),
 * mirroring ff_admin_resolved_tier in SQL.
 */
export async function getActiveManualGrantTier(
  admin: SupabaseClient,
  userId: string
): Promise<"pro" | "team" | null> {
  try {
    const { data, error } = await admin
      .from("admin_membership_grants")
      .select("tier, expires_at")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as { tier: string; expires_at: string | null };
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return null;
    return row.tier === "team" ? "team" : row.tier === "pro" ? "pro" : null;
  } catch {
    return null;
  }
}
