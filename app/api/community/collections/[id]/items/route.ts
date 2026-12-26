import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadVisiblePost } from "@/lib/community/server";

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

async function ownedCollection(admin: SupabaseClient, id: string, userId: string) {
  const { data } = await admin.from("community_collections").select("owner_id").eq("id", id).maybeSingle();
  const row = data as { owner_id: string } | null;
  return row && row.owner_id === userId ? row : null;
}

/** POST /api/community/collections/:id/items {postId} — add a post I
 *  can see to my own collection. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  if (!(await ownedCollection(admin, id, user.id))) {
    return NextResponse.json({ code: "not_found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as { postId?: unknown } | null;
  const postId = typeof body?.postId === "string" ? body.postId : "";
  if (!postId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const visible = await loadVisiblePost(admin, postId, user.id);
  if (!visible) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const { error } = await admin
    .from("community_collection_items")
    .insert({ collection_id: id, post_id: postId });
  if (error && (error as { code?: string }).code !== "23505") {
    return NextResponse.json({ code: "item_failed" }, { status: 500 });
  }
  await admin.from("community_collections").update({ updated_at: new Date().toISOString() }).eq("id", id);
  return NextResponse.json({ ok: true });
}

/** PUT /api/community/collections/:id/items {itemIds: string[]} — reorder collection items */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  if (!(await ownedCollection(admin, id, user.id))) {
    return NextResponse.json({ code: "not_found" }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as { itemIds?: unknown } | null;
  const itemIds = Array.isArray(body?.itemIds) ? (body.itemIds as string[]) : [];
  if (!itemIds.length) return NextResponse.json({ code: "invalid_request" }, { status: 400 });

  // Update positions for each item sequentially
  await Promise.all(
    itemIds.map((postId, index) =>
      admin
        .from("community_collection_items")
        .update({ position: index })
        .eq("collection_id", id)
        .eq("post_id", postId)
    )
  );

  await admin.from("community_collections").update({ updated_at: new Date().toISOString() }).eq("id", id);
  return NextResponse.json({ ok: true });
}

/** DELETE /api/community/collections/:id/items {postId} */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  if (!(await ownedCollection(admin, id, user.id))) {
    return NextResponse.json({ code: "not_found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as { postId?: unknown } | null;
  const postId = typeof body?.postId === "string" ? body.postId : "";
  if (!postId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  await admin
    .from("community_collection_items")
    .delete()
    .eq("collection_id", id)
    .eq("post_id", postId);
  return NextResponse.json({ ok: true });
}
