import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { POST_LIMITS } from "@/lib/community/policy";
import {
  loadVisiblePost, POST_COLS, shapePosts, type CommunityPostRow,
} from "@/lib/community/server";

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

interface CollectionRow {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  is_public: boolean;
  cover_preset?: string | null;
  cover_url?: string | null;
  sort_order?: string | null;
  created_at: string;
  updated_at: string;
}

async function loadCollection(admin: SupabaseClient, id: string) {
  const { data } = await admin
    .from("community_collections")
    .select("id, owner_id, title, description, is_public, cover_preset, cover_url, sort_order, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();
  return data as CollectionRow | null;
}

/** GET /api/community/collections/:id — owner, or anyone when public.
 *  Items are filtered to posts the viewer may actually see, returned in persisted position order. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  const col = await loadCollection(admin, id);
  if (!col || (col.owner_id !== user.id && !col.is_public)) {
    return NextResponse.json({ code: "not_found" }, { status: 404 });
  }

  // Order collection items by persisted custom position order first, then created_at desc
  const { data: itemRows } = await admin
    .from("community_collection_items")
    .select("post_id, position")
    .eq("collection_id", id)
    .order("position", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(50);

  const postIds = ((itemRows ?? []) as Array<{ post_id: string }>).map((r) => r.post_id);
  let posts: Awaited<ReturnType<typeof shapePosts>> = [];
  if (postIds.length) {
    const { data: postRows } = await admin.from("community_posts").select(POST_COLS).in("id", postIds);
    const byId = new Map(((postRows ?? []) as CommunityPostRow[]).map((p) => [p.id, p]));
    const visible: CommunityPostRow[] = [];
    for (const pid of postIds) {
      // Owner sees own posts (incl. drafts they collected); others need full visibility.
      const row = byId.get(pid);
      if (!row) continue;
      if (row.author_id === user.id) { visible.push(row); continue; }
      const v = await loadVisiblePost(admin, pid, user.id);
      if (v) visible.push(row);
    }
    posts = await shapePosts(admin, visible, user.id);
  }
  return NextResponse.json({
    collection: {
      id: col.id,
      title: col.title,
      description: col.description,
      isPublic: col.is_public,
      coverPreset: col.cover_preset ?? "midnight",
      coverUrl: col.cover_url ?? null,
      mine: col.owner_id === user.id,
      createdAt: col.created_at,
      updatedAt: col.updated_at,
    },
    posts,
  });
}

/** PATCH /api/community/collections/:id — owner-only rename, description, cover settings, or visibility. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  const col = await loadCollection(admin, id);
  if (!col || col.owner_id !== user.id) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.title !== undefined) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title || title.length > POST_LIMITS.collectionTitleMax) {
      return NextResponse.json({ code: "invalid_collection", message: `Titles are 1–${POST_LIMITS.collectionTitleMax} characters.` }, { status: 400 });
    }
    patch.title = title;
  }
  if (body.description !== undefined) {
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (description.length > POST_LIMITS.collectionDescriptionMax) {
      return NextResponse.json({ code: "invalid_collection", message: `Descriptions can be at most ${POST_LIMITS.collectionDescriptionMax} characters.` }, { status: 400 });
    }
    patch.description = description || null;
  }
  if (body.isPublic !== undefined) {
    if (typeof body.isPublic !== "boolean") {
      return NextResponse.json({ code: "invalid_collection", message: "Visibility must be on or off." }, { status: 400 });
    }
    patch.is_public = body.isPublic;
  }
  if (body.coverPreset !== undefined) {
    const validPresets = ["midnight", "aurora", "sunset", "slate", "cyber"];
    const preset = typeof body.coverPreset === "string" ? body.coverPreset.trim().toLowerCase() : "";
    if (!validPresets.includes(preset)) {
      return NextResponse.json({ code: "invalid_collection", message: "Invalid cover preset style." }, { status: 400 });
    }
    patch.cover_preset = preset;
  }
  if (body.coverUrl !== undefined) {
    if (body.coverUrl === null || body.coverUrl === "") {
      patch.cover_url = null;
    } else if (
      typeof body.coverUrl === "string" &&
      (body.coverUrl.startsWith("http://") || body.coverUrl.startsWith("https://")) &&
      body.coverUrl.length <= 500
    ) {
      patch.cover_url = body.coverUrl.trim();
    } else {
      return NextResponse.json({ code: "invalid_collection", message: "Invalid cover URL." }, { status: 400 });
    }
  }

  const { error } = await admin.from("community_collections").update(patch).eq("id", id);
  if (error) return NextResponse.json({ code: "collection_failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** DELETE /api/community/collections/:id — owner-only (items cascade). */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  const col = await loadCollection(admin, id);
  if (!col || col.owner_id !== user.id) return NextResponse.json({ code: "not_found" }, { status: 404 });
  const { error } = await admin.from("community_collections").delete().eq("id", id);
  if (error) return NextResponse.json({ code: "collection_failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
