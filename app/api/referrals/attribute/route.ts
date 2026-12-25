import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { attributeReferral } from "@/lib/credits/referral";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/referrals/attribute {code} — server-validated attribution of
 * the signed-in user to a referrer. Idempotent (first valid code wins).
 * Called automatically after sign-in when a referral code was captured
 * from the signup link / localStorage.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "referrals_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code : null;

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "referrals_not_configured" }, { status: 503 });

  const out: Awaited<ReturnType<typeof attributeReferral>> = await attributeReferral(admin, user.id, code).catch(
    () => ({ ok: false, reason: "error" }) as Awaited<ReturnType<typeof attributeReferral>>
  );
  if (!out.ok) {
    return NextResponse.json({ code: out.reason || "invalid_code" }, { status: 400 });
  }
  return NextResponse.json({ status: out.referral?.status ?? "recorded" });
}
