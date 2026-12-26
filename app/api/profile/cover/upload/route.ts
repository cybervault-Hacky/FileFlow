import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveIdentityTier } from "@/lib/membership/resolve";
import {
  MAX_COVER_FILE_BYTES,
  sniffCoverMime,
  extractCoverStoragePath,
} from "@/lib/community/covers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/profile/cover/upload
 * Pro-exclusive custom cover photo upload.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Storage not configured." }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Storage service unavailable." }, { status: 503 });

  // Server-enforced tier check: Free users cannot upload custom covers
  const tier = await resolveIdentityTier(admin, user.id, user.email);
  if (tier === "free") {
    return NextResponse.json(
      {
        error: "Custom cover photo uploads are exclusive to Pro and Team members.",
        code: "pro_required",
      },
      { status: 403 }
    );
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file") as File | null;
  if (!file) {
    return NextResponse.json({ error: "No image file provided." }, { status: 400 });
  }

  const arrayBuf = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);

  if (buffer.length === 0) {
    return NextResponse.json({ error: "The uploaded file is empty." }, { status: 400 });
  }

  if (buffer.length > MAX_COVER_FILE_BYTES) {
    return NextResponse.json(
      { error: "Image exceeds 8 MB limit. Please choose a smaller file." },
      { status: 413 }
    );
  }

  const header = new Uint8Array(buffer.buffer, buffer.byteOffset, Math.min(buffer.length, 32));
  const sniffed = sniffCoverMime(header);
  if (!sniffed) {
    return NextResponse.json(
      { error: "Unsupported image format. Please upload a JPG, PNG, or WebP file." },
      { status: 415 }
    );
  }

  // Ensure bucket exists
  try {
    await admin.storage.createBucket("profile-covers", { public: true });
  } catch {
    /* already exists */
  }

  // Read current cover to clean up replaced file
  const { data: currentProfile } = await admin
    .from("profiles")
    .select("cover_url")
    .eq("id", user.id)
    .maybeSingle();

  const oldStoragePath = extractCoverStoragePath(currentProfile?.cover_url, user.id);
  const storagePath = `${user.id}/cover-${Date.now()}.${sniffed.ext}`;

  const { error: uploadError } = await admin.storage
    .from("profile-covers")
    .upload(storagePath, buffer, {
      contentType: sniffed.mime,
      upsert: true,
    });

  if (uploadError) {
    console.error("[cover-upload] Storage upload failed:", uploadError);
    return NextResponse.json({ error: "Failed to store cover image." }, { status: 500 });
  }

  if (oldStoragePath && oldStoragePath !== storagePath) {
    await admin.storage.from("profile-covers").remove([oldStoragePath]).catch(() => undefined);
  }

  const { data: publicUrlData } = admin.storage.from("profile-covers").getPublicUrl(storagePath);
  const coverUrl = publicUrlData.publicUrl;

  const { error: dbError } = await admin
    .from("profiles")
    .update({ cover_url: coverUrl, updated_at: new Date().toISOString() })
    .eq("id", user.id);

  if (dbError) {
    console.error("[cover-upload] Profile update failed:", dbError);
    return NextResponse.json({ error: "Failed to update profile." }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    coverUrl,
    message: "Profile cover photo updated successfully.",
  });
}
