import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { POST_LIMITS } from "@/lib/community/policy";
import { getProfileByUsername } from "@/lib/community/server";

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

async function withCounts(admin: SupabaseClient, rows: CollectionRow[], sort = "recent") {
  if (!rows.length) return [];
  const { data: items } = await admin
    .from("community_collection_items")
    .select("collection_id")
    .in("collection_id", rows.map((r) => r.id));
  const counts = new Map<string, number>();
  for (const i of (items ?? []) as Array<{ collection_id: string }>) {
    counts.set(i.collection_id, (counts.get(i.collection_id) ?? 0) + 1);
  }
  const result = rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    isPublic: r.is_public,
    coverPreset: r.cover_preset ?? "midnight",
    coverUrl: r.cover_url ?? null,
    sortOrder: r.sort_order ?? "recent",
    itemCount: counts.get(r.id) ?? 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  if (sort === "title") {
    result.sort((a, b) => a.title.localeCompare(b.title));
  } else if (sort === "items") {
    result.sort((a, b) => b.itemCount - a.itemCount);
  }

  return result;
}

/** GET /api/community/collections — mine by default; ?username= lists
 *  that creator's PUBLIC collections only. ?sort=recent|title|items */
export async function GET(request: Request) {
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  const url = new URL(request.url);
  const username = (url.searchParams.get("username") ?? "").toLowerCase();
  const sort = url.searchParams.get("sort") ?? "recent";

  let ownerId = user.id;
  let publicOnly = false;
  if (username) {
    const target = await getProfileByUsername(admin, username);
    if (!target) return NextResponse.json({ code: "not_found" }, { status: 404 });
    ownerId = target.id;
    publicOnly = target.id !== user.id;
  }
  const q = admin
    .from("community_collections")
    .select("id, owner_id, title, description, is_public, cover_preset, cover_url, sort_order, created_at, updated_at")
    .eq("owner_id", ownerId)
    .order("updated_at", { ascending: false })
    .limit(50);
  const { data } = publicOnly ? await q.eq("is_public", true) : await q;
  return NextResponse.json({ collections: await withCounts(admin, (data ?? []) as CollectionRow[], sort) });
}

/** POST /api/community/collections {title, description?, isPublic?, coverPreset?, coverUrl?} */
export async function POST(request: Request) {
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  if (!title || title.length > POST_LIMITS.collectionTitleMax) {
    return NextResponse.json({ code: "invalid_collection", message: `Give the collection a title (1–${POST_LIMITS.collectionTitleMax} characters).` }, { status: 400 });
  }
  if (description.length > POST_LIMITS.collectionDescriptionMax) {
    return NextResponse.json({ code: "invalid_collection", message: `Descriptions can be at most ${POST_LIMITS.collectionDescriptionMax} characters.` }, { status: 400 });
  }

  const coverPreset = typeof body?.coverPreset === "string" ? body.coverPreset.trim().slice(0, 50) : "midnight";
  const coverUrl = typeof body?.coverUrl === "string" ? body.coverUrl.trim().slice(0, 500) : null;

  const { data, error } = await admin
    .from("community_collections")
    .insert({
      owner_id: user.id,
      title,
      description: description || null,
      is_public: body?.isPublic === true,
      cover_preset: coverPreset,
      cover_url: coverUrl,
      sort_order: "recent",
    })
    .select("id, owner_id, title, description, is_public, cover_preset, cover_url, sort_order, created_at, updated_at")
    .single();
  if (error || !data) return NextResponse.json({ code: "collection_failed" }, { status: 500 });
  const [created] = await withCounts(admin, [data as CollectionRow]);
  return NextResponse.json({ collection: created }, { status: 201 });
}
