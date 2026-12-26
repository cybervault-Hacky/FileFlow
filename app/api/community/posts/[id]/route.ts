import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { validatePostInput } from "@/lib/community/policy";
import {
  loadVisiblePost, POST_COLS, shapePosts, getProfile, type CommunityPostRow,
} from "@/lib/community/server";
import { normalizeWorkflowConfig } from "../route";
import { notifyUser } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authed() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: NextResponse.json({ code: "unauthorized" }, { status: 401 }) };
  const admin = getSupabaseAdminClient();
  if (!admin) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  return { user: userData.user, admin };
}

const ASSET_URL_TTL_SECONDS = 3600;

/** GET /api/community/posts/:id — post detail with assets (visibility-gated). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;

  const visible = await loadVisiblePost(admin, id, user.id);
  if (!visible) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const { data: assetRows } = await admin
    .from("community_post_assets")
    .select("id, storage_path, filename, mime_type, size_bytes, kind, created_at")
    .eq("post_id", id)
    .order("created_at", { ascending: true });
  const assets = [];
  for (const a of (assetRows ?? []) as Array<Record<string, unknown>>) {
    const { data: signed } = await admin.storage
      .from("community-assets")
      .createSignedUrl(String(a.storage_path), ASSET_URL_TTL_SECONDS);
    assets.push({
      id: a.id,
      filename: a.filename,
      mimeType: a.mime_type,
      sizeBytes: Number(a.size_bytes ?? 0),
      kind: a.kind,
      createdAt: a.created_at,
      url: signed?.signedUrl ?? null,
    });
  }

  const [shaped] = await shapePosts(admin, [visible.post], user.id, { includeWorkflowConfig: true });
  return NextResponse.json({ post: shaped, assets });
}

/** PATCH /api/community/posts/:id — author-only edit / publish /
 *  unpublish / visibility change. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;

  const { data: row } = await admin.from("community_posts").select(POST_COLS).eq("id", id).maybeSingle();
  const post = row as CommunityPostRow | null;
  if (!post || post.author_id !== user.id) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ code: "invalid_request" }, { status: 400 });

  const normalized = validatePostInput({
    type: String(body.type ?? post.type),
    title: String(body.title ?? post.title),
    body: (body.body as string | null | undefined) ?? post.body,
    category: (body.category as string | null | undefined) ?? post.category,
    visibility: (body.visibility as string | null | undefined) ?? post.visibility,
    externalUrl: (body.externalUrl as string | null | undefined) ?? post.external_url,
  });
  if (typeof normalized === "string") {
    return NextResponse.json({ code: "invalid_post", message: normalized }, { status: 400 });
  }

  let workflowConfig: { name: string; steps: unknown[] } | null = null;
  if (normalized.type === "workflow") {
    const rawCfg = body.workflowConfig ?? post.workflow_config;
    const cfg = normalizeWorkflowConfig(rawCfg, normalized.title);
    if (typeof cfg === "string") {
      return NextResponse.json({ code: "invalid_workflow", message: cfg }, { status: 400 });
    }
    workflowConfig = cfg;
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    type: normalized.type,
    title: normalized.title,
    body: normalized.body,
    category: normalized.category,
    visibility: normalized.visibility,
    external_url: normalized.externalUrl,
    workflow_config: workflowConfig,
    updated_at: now,
  };
  if (body.status === "published" && post.status !== "published") {
    patch.status = "published";
    patch.published_at = now;
  } else if (body.status === "draft" && post.status === "published") {
    patch.status = "draft";
    patch.published_at = null;
  }

  const isDraftToPublished = body.status === "published" && post.status !== "published";

  const { data, error } = await admin
    .from("community_posts")
    .update(patch)
    .eq("id", id)
    .select(POST_COLS)
    .single();
  if (error || !data) return NextResponse.json({ code: "post_update_failed" }, { status: 500 });

  if (isDraftToPublished && normalized.visibility === "public") {
    // Asynchronously notify followers on genuine draft-to-published transition
    (async () => {
      try {
        const { data: followers } = await admin
          .from("creator_follows")
          .select("follower_id")
          .eq("followee_id", user.id)
          .eq("status", "accepted")
          .limit(100);

        const { data: blocks } = await admin
          .from("blocks")
          .select("blocker_id, blocked_id")
          .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`);

        const blockedSet = new Set<string>();
        for (const b of (blocks ?? []) as Array<{ blocker_id: string; blocked_id: string }>) {
          blockedSet.add(b.blocker_id === user.id ? b.blocked_id : b.blocker_id);
        }

        const myProfile = await getProfile(admin, user.id);
        const myName = myProfile?.display_name?.trim() || myProfile?.username || "A creator you follow";

        for (const f of (followers ?? []) as Array<{ follower_id: string }>) {
          if (f.follower_id !== user.id && !blockedSet.has(f.follower_id)) {
            await notifyUser(admin, {
              userId: f.follower_id,
              type: "following_post_published",
              category: "community",
              title: "New post from a creator you follow",
              body: `${myName} published: “${normalized.title.slice(0, 80)}”`,
              link: `/app/community/post/${data.id}`,
              actorId: user.id,
              entityId: data.id,
            });
          }
        }
      } catch {
        /* non-blocking */
      }
    })().catch(() => {});
  }

  const [shaped] = await shapePosts(admin, [data as CommunityPostRow], user.id, {
    includeWorkflowConfig: true,
  });
  return NextResponse.json({ post: shaped });
}

/** DELETE /api/community/posts/:id — author-only. Removes stored
 *  assets (best-effort) then the post (likes/bookmarks cascade). */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;

  const { data: row } = await admin.from("community_posts").select("id, author_id").eq("id", id).maybeSingle();
  const post = row as { author_id: string } | null;
  if (!post || post.author_id !== user.id) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const { data: assetRows } = await admin
    .from("community_post_assets")
    .select("storage_path")
    .eq("post_id", id);
  const paths = ((assetRows ?? []) as Array<{ storage_path: string }>).map((a) => a.storage_path);
  if (paths.length) {
    await admin.storage.from("community-assets").remove(paths).catch(() => undefined);
  }
  const { error } = await admin.from("community_posts").delete().eq("id", id);
  if (error) return NextResponse.json({ code: "delete_failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
