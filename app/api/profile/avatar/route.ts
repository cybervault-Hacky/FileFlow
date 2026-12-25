import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { identityTierForEntitlement } from "@/lib/membership/tiers";
import { avatarById, canUseAvatar, effectiveAvatarId } from "@/lib/membership/avatars";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/profile/avatar {avatarId} — select a catalog avatar.
 * Server-authoritative: the caller's identity tier is resolved from
 * their real plan_entitlements row; locked avatars are rejected (403).
 * Client claims about tier are never trusted.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "avatars_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { avatarId?: unknown } | null;
  const avatarId = typeof body?.avatarId === "string" ? body.avatarId : "";
  const def = avatarById(avatarId);
  if (!def) return NextResponse.json({ code: "unknown_avatar" }, { status: 400 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "avatars_not_configured" }, { status: 503 });

  const { data: entitlement } = await admin
    .from("plan_entitlements")
    .select("plan, status, current_period_end")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const tier = identityTierForEntitlement(entitlement as never);
  if (!canUseAvatar(def, tier)) {
    return NextResponse.json({ code: "avatar_locked", requiredTier: def.requiredTier }, { status: 403 });
  }

  const { error } = await admin
    .from("profiles")
    .update({ avatar_id: def.id, updated_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) return NextResponse.json({ code: "save_failed" }, { status: 500 });
  return NextResponse.json({ avatarId: effectiveAvatarId(def.id, tier), tier });
}
