import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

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

/** POST /api/community/collections/:id/duplicate — clone a collection and its items.
 *  The duplicate is strictly private by default to prevent accidental leaks. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;

  const { data: source } = await admin
    .from("community_collections")
    .select("id, owner_id, title, description, is_public, cover_preset, cover_url")
    .eq("id", id)
    .maybeSingle();

  if (!source) {
    return NextResponse.json({ code: "not_found" }, { status: 404 });
  }

  // Cloner must own the collection or the collection must be public
  if (source.owner_id !== user.id && !source.is_public) {
    return NextResponse.json({ code: "forbidden" }, { status: 403 });
  }

  const newTitle = `Copy of ${source.title}`.slice(0, 60);

  // Insert cloned collection (always private by default!)
  const { data: cloned, error: cloneError } = await admin
    .from("community_collections")
    .insert({
      owner_id: user.id,
      title: newTitle,
      description: source.description,
      is_public: false, // Strict requirement: duplicate is always private initially
      cover_preset: source.cover_preset ?? "midnight",
      cover_url: source.cover_url,
      sort_order: "recent",
    })
    .select("id, owner_id, title, description, is_public, cover_preset, cover_url, created_at, updated_at")
    .single();

  if (cloneError || !cloned) {
    return NextResponse.json({ code: "clone_failed" }, { status: 500 });
  }

  // Copy post items
  const { data: sourceItems } = await admin
    .from("community_collection_items")
    .select("post_id, position")
    .eq("collection_id", id);

  if (sourceItems && sourceItems.length > 0) {
    const itemRows = sourceItems.map((item) => ({
      collection_id: cloned.id,
      post_id: item.post_id,
      position: item.position ?? 0,
    }));
    await admin.from("community_collection_items").insert(itemRows);
  }

  return NextResponse.json({
    collection: {
      id: cloned.id,
      title: cloned.title,
      description: cloned.description,
      isPublic: cloned.is_public,
      coverPreset: cloned.cover_preset ?? "midnight",
      coverUrl: cloned.cover_url ?? null,
      itemCount: sourceItems?.length ?? 0,
      createdAt: cloned.created_at,
      updatedAt: cloned.updated_at,
    },
  }, { status: 201 });
}
