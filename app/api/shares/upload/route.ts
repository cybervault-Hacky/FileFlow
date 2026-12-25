import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertAcceptedFriends, sanitizeFilename, SHARE_MIME_ALLOWLIST, shareLimits } from "@/lib/social/chat";
import { notifyUser } from "@/lib/notifications";
import { parseShareControls } from "@/lib/social/share-policy";
import { hashSharePassword } from "@/lib/social/share-security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function storagePath(userId: string): string {
  const rand = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  return `${userId}/shares/${rand}`;
}

/**
 * POST /api/shares/upload (multipart: file, recipientId) — upload a copy
 * of a file into the private `shared-files` bucket and record the share.
 * Honest constraint: the recipient receives a STORED COPY in private
 * Supabase Storage (shown in the UI before upload). Accepted-friends
 * only, no blocks, MIME allowlist, size + quota limits enforced.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file") as File | null;
  const recipientId = String(form?.get("recipientId") ?? "");
  if (!file || !recipientId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });

  // Sender-chosen expiry / download limit / optional password. Defaults
  // preserve the previous behaviour (30-day expiry, unlimited downloads).
  const controls = parseShareControls({
    expiresInHours: form?.get("expiresInHours") ?? undefined,
    maxDownloads: form?.get("maxDownloads") ?? undefined,
    password: form?.get("password") ?? undefined,
  });
  if (typeof controls === "string") {
    return NextResponse.json({ code: "invalid_share_controls", message: controls }, { status: 400 });
  }

  const limits = shareLimits();
  const filename = sanitizeFilename(file.name || "file");
  if (!SHARE_MIME_ALLOWLIST.has(file.type)) {
    return NextResponse.json({ code: "unsupported_type", message: "That file type isn’t supported for sharing yet." }, { status: 415 });
  }
  if (file.size === 0) return NextResponse.json({ code: "empty_file" }, { status: 400 });
  if (file.size > limits.maxFileBytes) {
    return NextResponse.json(
      { code: "file_too_large", message: `Files over ${Math.round(limits.maxFileBytes / (1024 * 1024))} MB can’t be shared right now.` },
      { status: 413 }
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });

  if (!(await assertAcceptedFriends(admin, user.id, recipientId))) {
    return NextResponse.json({ code: "not_friends" }, { status: 403 });
  }

  const { data: usedRows } = await admin
    .from("file_shares")
    .select("size_bytes")
    .eq("sender_id", user.id)
    .eq("status", "active");
  const used = ((usedRows ?? []) as Array<{ size_bytes: number }>).reduce((s, r) => s + Number(r.size_bytes ?? 0), 0);
  if (used + file.size > limits.quotaBytes) {
    return NextResponse.json(
      { code: "quota_exceeded", message: "You’ve reached your sharing storage limit. Revoke an older share to free space." },
      { status: 413 }
    );
  }

  const path = storagePath(user.id);
  const bytes = Buffer.from(await file.arrayBuffer());
  const { error: upErr } = await admin.storage.from("shared-files").upload(path, bytes, {
    contentType: file.type,
    upsert: false,
  });
  if (upErr) return NextResponse.json({ code: "upload_failed" }, { status: 500 });

  const passwordHash = controls.password
    ? await hashSharePassword(controls.password)
    : null;

  const { data: share, error } = await admin
    .from("file_shares")
    .insert({
      sender_id: user.id,
      recipient_id: recipientId,
      storage_path: path,
      filename,
      mime_type: file.type,
      size_bytes: file.size,
      status: "active",
      expires_at: controls.expiresAt,
      max_downloads: controls.maxDownloads,
      password_hash: passwordHash?.hash ?? null,
      password_salt: passwordHash?.salt ?? null,
    })
    .select("id, filename, mime_type, size_bytes, created_at, expires_at, max_downloads, download_count")
    .maybeSingle();
  if (error || !share) {
    await admin.storage.from("shared-files").remove([path]).catch(() => undefined);
    return NextResponse.json({ code: "share_failed" }, { status: 500 });
  }

  await notifyUser(admin, {
    userId: recipientId,
    type: "file_shared",
    title: "New shared file",
    body: `A friend shared “${filename}” with you.`,
    link: `/app/chat/${user.id}`,
    actorId: user.id,
    entityId: (share as { id: string }).id,
  });
  return NextResponse.json({ share });
}
