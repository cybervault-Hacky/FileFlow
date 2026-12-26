import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveIdentityTier } from "@/lib/membership/resolve";
import { frameById, canUseFrame } from "@/lib/membership/frames";
import { resolveUserBadgeIds } from "@/lib/community/badges";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/profile/frame
 * Select an avatar frame.
 * Server-authoritative: caller's tier and earned achievements are checked server-side.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service not configured." }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { frameId?: unknown } | null;
  const frameId = typeof body?.frameId === "string" ? body.frameId : "frame-none";
  const frame = frameById(frameId);

  const [tier, earnedBadges] = await Promise.all([
    resolveIdentityTier(admin, user.id, user.email),
    resolveUserBadgeIds(admin, user.id, user.email),
  ]);

  if (!canUseFrame(frame, tier, earnedBadges)) {
    return NextResponse.json(
      {
        error: `The ${frame.label} frame is locked for your current plan or achievements.`,
        code: "frame_locked",
      },
      { status: 403 }
    );
  }

  const { error } = await admin
    .from("profiles")
    .update({ frame_id: frame.id, updated_at: new Date().toISOString() })
    .eq("id", user.id);

  if (error) {
    return NextResponse.json({ error: "Failed to update avatar frame." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, frameId: frame.id });
}
