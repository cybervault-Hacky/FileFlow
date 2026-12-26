import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveIdentityTier } from "@/lib/membership/resolve";
import {
  MAX_AVATAR_FILE_BYTES,
  sniffAvatarMime,
  extractAvatarStoragePath,
} from "@/lib/membership/custom-avatar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/profile/avatar/custom
 * Pro-exclusive custom avatar upload.
 * Validates server-side membership eligibility: Free users are strictly forbidden (403).
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Storage not configured." }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Storage service unavailable." }, { status: 503 });

  // Server-side membership check (Developer override -> real entitlement)
  const tier = await resolveIdentityTier(admin, user.id, user.email);
  if (tier === "free") {
    return NextResponse.json(
      {
        error: "Custom avatar uploads are exclusive to Pro and Team members.",
        code: "pro_required",
      },
      { status: 403 }
    );
  }

  let buffer: Buffer;
  let rawFilename = "avatar";

  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    const file = form?.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No image file provided." }, { status: 400 });
    }
    rawFilename = file.name || "avatar";
    const arrayBuf = await file.arrayBuffer();
    buffer = Buffer.from(arrayBuf);
  } else if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as { image?: unknown } | null;
    if (typeof body?.image !== "string" || !body.image) {
      return NextResponse.json({ error: "No image data provided." }, { status: 400 });
    }
    // Handle data URL: data:image/png;base64,...
    const base64Data = body.image.replace(/^data:image\/[a-z]+;base64,/, "");
    buffer = Buffer.from(base64Data, "base64");
  } else {
    return NextResponse.json({ error: "Unsupported request format." }, { status: 400 });
  }

  if (buffer.length === 0) {
    return NextResponse.json({ error: "The uploaded file is empty." }, { status: 400 });
  }

  if (buffer.length > MAX_AVATAR_FILE_BYTES) {
    return NextResponse.json(
      { error: "Image exceeds 5 MB limit. Please choose a smaller image." },
      { status: 413 }
    );
  }

  // Magic byte sniff — reject disguised executables, HTML, text, SVGs, etc.
  const header = new Uint8Array(buffer.buffer, buffer.byteOffset, Math.min(buffer.length, 32));
  const sniffed = sniffAvatarMime(header);
  if (!sniffed) {
    return NextResponse.json(
      { error: "Unsupported image format. Please upload a JPG, PNG, or WebP image." },
      { status: 415 }
    );
  }

  // Ensure bucket exists
  try {
    await admin.storage.createBucket("avatars", { public: true });
  } catch {
    /* already exists */
  }

  // Read current profile to clean up old avatar
  const { data: currentProfile } = await admin
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  const oldStoragePath = extractAvatarStoragePath(currentProfile?.avatar_url, user.id);

  // Secure user-scoped storage path: {userId}/avatar-{timestamp}.{ext}
  const storagePath = `${user.id}/avatar-${Date.now()}.${sniffed.ext}`;

  const { error: uploadError } = await admin.storage
    .from("avatars")
    .upload(storagePath, buffer, {
      contentType: sniffed.mime,
      upsert: true,
    });

  if (uploadError) {
    console.error("[avatar-upload] Storage upload failed:", uploadError);
    return NextResponse.json({ error: "Failed to store avatar image." }, { status: 500 });
  }

  // Clean up replaced avatar file when safe
  if (oldStoragePath && oldStoragePath !== storagePath) {
    await admin.storage.from("avatars").remove([oldStoragePath]).catch(() => undefined);
  }

  const { data: publicUrlData } = admin.storage.from("avatars").getPublicUrl(storagePath);
  const avatarUrl = publicUrlData.publicUrl;

  // Persist to profiles
  const { error: dbError } = await admin
    .from("profiles")
    .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
    .eq("id", user.id);

  if (dbError) {
    console.error("[avatar-upload] Profile update failed:", dbError);
    return NextResponse.json({ error: "Failed to update profile." }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    avatarUrl,
    message: "Profile avatar updated successfully.",
  });
}

/**
 * DELETE /api/profile/avatar/custom
 * Removes custom avatar and restores default avatar.
 */
export async function DELETE() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Storage not configured." }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Storage service unavailable." }, { status: 503 });

  const { data: profile } = await admin
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  const oldStoragePath = extractAvatarStoragePath(profile?.avatar_url, user.id);
  if (oldStoragePath) {
    await admin.storage.from("avatars").remove([oldStoragePath]).catch(() => undefined);
  }

  await admin
    .from("profiles")
    .update({ avatar_url: null, updated_at: new Date().toISOString() })
    .eq("id", user.id);

  return NextResponse.json({
    ok: true,
    avatarUrl: null,
    message: "Custom avatar removed. Restored default avatar.",
  });
}

/**
 * GET /api/profile/avatar/custom
 * Query status: current custom avatar URL and eligibility.
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Storage not configured." }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Storage service unavailable." }, { status: 503 });

  const tier = await resolveIdentityTier(admin, user.id, user.email);
  const { data: profile } = await admin
    .from("profiles")
    .select("avatar_url, avatar_id")
    .eq("id", user.id)
    .maybeSingle();

  return NextResponse.json({
    avatarUrl: profile?.avatar_url ?? null,
    avatarId: profile?.avatar_id ?? "free-default",
    canUpload: tier !== "free",
    tier,
  });
}
