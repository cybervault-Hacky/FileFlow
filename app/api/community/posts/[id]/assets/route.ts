import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { POST_LIMITS } from "@/lib/community/policy";
import { sanitizeFilename } from "@/lib/social/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ASSETS_PER_POST = 6;

const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const FILE_MIMES = new Set([
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);
const ZIP_MIMES = new Set([
  "application/zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

/** Magic-byte signature check for binary formats (text formats pass on
 *  MIME + size alone). Mismatches are rejected — never trusted. */
async function signatureOk(bytes: Uint8Array, mime: string): Promise<boolean> {
  const h = bytes.subarray(0, 12);
  const starts = (s: string) => s.split("").every((c, i) => h[i] === c.charCodeAt(0));
  if (mime === "image/png") return h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47;
  if (mime === "image/jpeg") return h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
  if (mime === "image/gif") return starts("GIF8");
  if (mime === "image/webp") {
    return starts("RIFF") && String.fromCharCode(h[8] ?? 0, h[9] ?? 0, h[10] ?? 0, h[11] ?? 0) === "WEBP";
  }
  if (mime === "application/pdf") return starts("%PDF");
  if (ZIP_MIMES.has(mime)) return h[0] === 0x50 && h[1] === 0x4b;
  return true;
}

async function authed() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: NextResponse.json({ code: "unauthorized" }, { status: 401 }) };
  const admin = getSupabaseAdminClient();
  if (!admin) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  return { user: userData.user, admin };
}

/** POST /api/community/posts/:id/assets (multipart file) — attach an
 *  image preview or authorized file to my own post. Stored in the
 *  private community-assets bucket under a random path; served only
 *  via visibility-checked signed URLs. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: postId } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;

  const { data: post } = await admin
    .from("community_posts")
    .select("id, author_id")
    .eq("id", postId)
    .maybeSingle();
  const p = post as { author_id: string } | null;
  if (!p || p.author_id !== user.id) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const { count } = await admin
    .from("community_post_assets")
    .select("id", { count: "exact", head: true })
    .eq("post_id", postId);
  if ((count ?? 0) >= MAX_ASSETS_PER_POST) {
    return NextResponse.json({ code: "too_many_assets", message: `A post can have at most ${MAX_ASSETS_PER_POST} attachments.` }, { status: 400 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file") as File | null;
  if (!file) return NextResponse.json({ code: "invalid_request" }, { status: 400 });

  const isImage = IMAGE_MIMES.has(file.type);
  if (!isImage && !FILE_MIMES.has(file.type)) {
    return NextResponse.json({ code: "unsupported_type", message: "That file type can’t be attached to a post." }, { status: 415 });
  }
  const maxBytes = isImage ? POST_LIMITS.imageBytesMax : POST_LIMITS.fileBytesMax;
  if (file.size === 0) return NextResponse.json({ code: "empty_file" }, { status: 400 });
  if (file.size > maxBytes) {
    return NextResponse.json(
      { code: "file_too_large", message: `Files over ${Math.round(maxBytes / (1024 * 1024))} MB can’t be attached.` },
      { status: 413 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!(await signatureOk(bytes, file.type))) {
    return NextResponse.json({ code: "invalid_file", message: "That file doesn’t look like its declared type, so it wasn’t attached." }, { status: 415 });
  }

  const filename = sanitizeFilename(file.name || "attachment");
  const path = `${user.id}/posts/${postId}/${randomUUID()}`;
  const { error: upErr } = await admin.storage
    .from("community-assets")
    .upload(path, bytes, { contentType: file.type, upsert: false });
  if (upErr) return NextResponse.json({ code: "upload_failed" }, { status: 500 });

  const { data: asset, error } = await admin
    .from("community_post_assets")
    .insert({
      post_id: postId,
      storage_path: path,
      filename,
      mime_type: file.type,
      size_bytes: file.size,
      kind: isImage ? "image" : "file",
    })
    .select("id, filename, mime_type, size_bytes, kind, created_at")
    .single();
  if (error || !asset) {
    await admin.storage.from("community-assets").remove([path]).catch(() => undefined);
    return NextResponse.json({ code: "asset_failed" }, { status: 500 });
  }
  return NextResponse.json({ asset }, { status: 201 });
}

/** DELETE /api/community/posts/:id/assets?assetId=… — author-only. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: postId } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  const assetId = new URL(request.url).searchParams.get("assetId") ?? "";
  if (!assetId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });

  const { data: post } = await admin.from("community_posts").select("author_id").eq("id", postId).maybeSingle();
  const p = post as { author_id: string } | null;
  if (!p || p.author_id !== user.id) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const { data: asset } = await admin
    .from("community_post_assets")
    .select("storage_path")
    .eq("id", assetId)
    .eq("post_id", postId)
    .maybeSingle();
  const a = asset as { storage_path: string } | null;
  if (!a) return NextResponse.json({ code: "not_found" }, { status: 404 });

  await admin.from("community_post_assets").delete().eq("id", assetId);
  await admin.storage.from("community-assets").remove([a.storage_path]).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
