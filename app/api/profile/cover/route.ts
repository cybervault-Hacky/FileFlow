import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { COVER_PRESETS, extractCoverStoragePath } from "@/lib/community/covers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/profile/cover
 * Select a cover gradient preset (available to all users).
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service not configured." }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { presetId?: unknown } | null;
  const presetId = typeof body?.presetId === "string" ? body.presetId : "";
  const validPreset = COVER_PRESETS.some((p) => p.id === presetId);
  if (!validPreset) {
    return NextResponse.json({ error: "Invalid cover preset." }, { status: 400 });
  }

  const { error } = await admin
    .from("profiles")
    .update({ cover_preset: presetId, updated_at: new Date().toISOString() })
    .eq("id", user.id);

  if (error) {
    return NextResponse.json({ error: "Failed to update cover preset." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, coverPreset: presetId });
}

/**
 * DELETE /api/profile/cover
 * Removes custom cover photo and resets to selected preset.
 */
export async function DELETE() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service not configured." }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: profile } = await admin
    .from("profiles")
    .select("cover_url")
    .eq("id", user.id)
    .maybeSingle();

  const oldStoragePath = extractCoverStoragePath(profile?.cover_url, user.id);
  if (oldStoragePath) {
    await admin.storage.from("profile-covers").remove([oldStoragePath]).catch(() => undefined);
  }

  const { error } = await admin
    .from("profiles")
    .update({ cover_url: null, updated_at: new Date().toISOString() })
    .eq("id", user.id);

  if (error) {
    return NextResponse.json({ error: "Failed to remove cover image." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, coverUrl: null });
}
