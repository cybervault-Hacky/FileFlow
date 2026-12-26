import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { validateProfilePatch } from "@/lib/community/policy";
import { getProfile, shapeCreator, verifiedCreatorIds } from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PATCH /api/community/profile — edit my own creator profile fields
 *  (bio, website, category, public/private). Server-validated; the
 *  database CHECK constraints mirror the same limits. */
export async function PATCH(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const patch = validateProfilePatch({
    bio: body.bio,
    websiteUrl: body.websiteUrl,
    githubUrl: body.githubUrl,
    portfolioUrl: body.portfolioUrl,
    twitterUrl: body.twitterUrl,
    linkedinUrl: body.linkedinUrl,
    creatorCategory: body.creatorCategory,
    isProfilePublic: body.isProfilePublic,
    coverPreset: body.coverPreset,
    frameId: body.frameId,
  });
  if (typeof patch === "string") {
    return NextResponse.json({ code: "invalid_profile", message: patch }, { status: 400 });
  }
  if (!Object.keys(patch).length) {
    return NextResponse.json({ code: "invalid_request", message: "Nothing to update." }, { status: 400 });
  }
  const { error } = await admin.from("profiles").update(patch).eq("id", user.id);
  if (error) return NextResponse.json({ code: "profile_update_failed" }, { status: 500 });

  const [row, verified] = await Promise.all([
    getProfile(admin, user.id),
    verifiedCreatorIds(admin, [user.id]),
  ]);
  if (!row) return NextResponse.json({ code: "not_found" }, { status: 404 });
  return NextResponse.json({ creator: shapeCreator(row, verified.has(user.id)) });
}
