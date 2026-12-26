import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface UserBookmarkItem {
  id: string;
  itemType: "tool" | "post" | "workflow" | "resource" | "other";
  itemId: string;
  title: string;
  description: string | null;
  category: string | null;
  url: string;
  metadata: Record<string, unknown>;
  collectionId: string | null;
  createdAt: string;
  isUnavailable?: boolean;
}

/** GET /api/bookmarks — list my universal bookmarks with search, type filter, collections, and sort */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "bookmarks_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "bookmarks_not_configured" }, { status: 503 });

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").toLowerCase().trim();
  const itemType = (url.searchParams.get("type") ?? "").toLowerCase().trim();
  const category = (url.searchParams.get("category") ?? "").trim();
  const collectionId = url.searchParams.get("collectionId");
  const sort = url.searchParams.get("sort") === "title" ? "title" : "recent";
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
  const offset = Math.min(1000, Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0));

  let query = admin
    .from("user_bookmarks")
    .select("id, item_type, item_id, title, description, category, url, metadata, collection_id, created_at")
    .eq("user_id", user.id);

  if (itemType && itemType !== "all") {
    query = query.eq("item_type", itemType);
  }
  if (category && category !== "all") {
    query = query.eq("category", category);
  }
  if (collectionId) {
    if (collectionId === "none") {
      query = query.is("collection_id", null);
    } else {
      query = query.eq("collection_id", collectionId);
    }
  }

  if (sort === "title") {
    query = query.order("title", { ascending: true });
  } else {
    query = query.order("created_at", { ascending: false });
  }

  const { data, error } = await query.range(offset, offset + limit - 1);
  if (error) {
    return NextResponse.json({ bookmarks: [], totalCount: 0 });
  }

  type Row = {
    id: string;
    item_type: "tool" | "post" | "workflow" | "resource" | "other";
    item_id: string;
    title: string;
    description: string | null;
    category: string | null;
    url: string;
    metadata: Record<string, unknown>;
    collection_id: string | null;
    created_at: string;
  };

  const rows = (data ?? []) as Row[];

  // For community posts or resources, check if content is still available
  const postIds = rows.filter((r) => r.item_type === "post" || r.item_type === "workflow" || r.item_type === "resource").map((r) => r.item_id);
  const availablePostIds = new Set<string>();
  if (postIds.length) {
    const { data: posts } = await admin
      .from("community_posts")
      .select("id")
      .in("id", postIds);
    for (const p of (posts ?? []) as Array<{ id: string }>) {
      availablePostIds.add(p.id);
    }
  }

  const bookmarks: UserBookmarkItem[] = rows.map((r) => {
    const isPostType = r.item_type === "post" || r.item_type === "workflow" || r.item_type === "resource";
    const isUnavailable = isPostType ? !availablePostIds.has(r.item_id) : false;

    return {
      id: r.id,
      itemType: r.item_type,
      itemId: r.item_id,
      title: r.title,
      description: r.description,
      category: r.category,
      url: r.url,
      metadata: r.metadata ?? {},
      collectionId: r.collection_id,
      createdAt: r.created_at,
      isUnavailable,
    };
  });

  // Filter in-memory if search term q is provided
  const filtered = q
    ? bookmarks.filter((b) =>
        b.title.toLowerCase().includes(q) ||
        (b.description && b.description.toLowerCase().includes(q)) ||
        (b.category && b.category.toLowerCase().includes(q))
      )
    : bookmarks;

  return NextResponse.json({ bookmarks: filtered, totalCount: filtered.length });
}

/** POST /api/bookmarks — save or update an item */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "bookmarks_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "bookmarks_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as {
    itemType?: string;
    itemId?: string;
    title?: string;
    description?: string;
    category?: string;
    url?: string;
    metadata?: Record<string, unknown>;
    collectionId?: string | null;
  } | null;

  if (!body || !body.itemType || !body.itemId || !body.title || !body.url) {
    return NextResponse.json({ code: "invalid_bookmark", message: "itemType, itemId, title, and url are required." }, { status: 400 });
  }

  const validTypes = ["tool", "post", "workflow", "resource", "other"] as const;
  const itemType = body.itemType.toLowerCase();
  if (!validTypes.includes(itemType as (typeof validTypes)[number])) {
    return NextResponse.json({ code: "invalid_item_type" }, { status: 400 });
  }

  // Before inserting a bookmark with collectionId, verify collection exists and belongs to the authenticated user
  if (body.collectionId) {
    const { data: col } = await admin
      .from("community_collections")
      .select("id, owner_id")
      .eq("id", body.collectionId)
      .maybeSingle();

    if (!col || col.owner_id !== user.id) {
      return NextResponse.json(
        { code: "forbidden_collection", message: "You can only add items to your own collections." },
        { status: 403 }
      );
    }
  }

  const payload = {
    user_id: user.id,
    item_type: itemType,
    item_id: String(body.itemId).slice(0, 100),
    title: String(body.title).slice(0, 200),
    description: body.description ? String(body.description).slice(0, 500) : null,
    category: body.category ? String(body.category).slice(0, 100) : null,
    url: String(body.url).slice(0, 500),
    metadata: body.metadata && typeof body.metadata === "object" ? body.metadata : {},
    collection_id: body.collectionId ?? null,
  };

  const { data, error } = await admin
    .from("user_bookmarks")
    .upsert(payload, { onConflict: "user_id,item_type,item_id" })
    .select("id, item_type, item_id, title, description, category, url, metadata, collection_id, created_at")
    .single();

  if (error || !data) {
    return NextResponse.json({ code: "save_bookmark_failed" }, { status: 500 });
  }

  // If it's a post, also sync with community_bookmarks
  if (itemType === "post" || itemType === "workflow" || itemType === "resource") {
    try {
      await admin
        .from("community_bookmarks")
        .upsert({ user_id: user.id, post_id: payload.item_id }, { onConflict: "user_id,post_id" });
    } catch {
      /* non-blocking */
    }
  }

  return NextResponse.json({
    bookmark: {
      id: data.id,
      itemType: data.item_type,
      itemId: data.item_id,
      title: data.title,
      description: data.description,
      category: data.category,
      url: data.url,
      metadata: data.metadata,
      collectionId: data.collection_id,
      createdAt: data.created_at,
    },
  }, { status: 201 });
}

/** DELETE /api/bookmarks — remove a bookmark by id OR by itemType + itemId */
export async function DELETE(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "bookmarks_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "bookmarks_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    itemType?: string;
    itemId?: string;
  } | null;

  if (!body?.id && (!body?.itemType || !body?.itemId)) {
    return NextResponse.json({ code: "invalid_request", message: "Provide id or itemType and itemId" }, { status: 400 });
  }

  let query = admin.from("user_bookmarks").delete().eq("user_id", user.id);
  if (body.id) {
    query = query.eq("id", body.id);
  } else if (body.itemType && body.itemId) {
    query = query.eq("item_type", body.itemType).eq("item_id", body.itemId);
  }

  const { error } = await query;
  if (error) {
    return NextResponse.json({ code: "delete_failed" }, { status: 500 });
  }

  // Also remove from community_bookmarks if relevant
  if (body.itemId && (body.itemType === "post" || body.itemType === "workflow" || body.itemType === "resource")) {
    try {
      await admin.from("community_bookmarks").delete().eq("user_id", user.id).eq("post_id", body.itemId);
    } catch {
      /* non-blocking */
    }
  }

  return NextResponse.json({ ok: true });
}

/** PATCH /api/bookmarks — move item into or out of a collection */
export async function PATCH(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "bookmarks_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "bookmarks_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    collectionId?: string | null;
  } | null;

  if (!body?.id) {
    return NextResponse.json({ code: "invalid_request", message: "id is required" }, { status: 400 });
  }

  // If assigning to a collection, verify user owns the collection
  if (body.collectionId) {
    const { data: col } = await admin
      .from("community_collections")
      .select("id, owner_id")
      .eq("id", body.collectionId)
      .maybeSingle();

    if (!col || col.owner_id !== user.id) {
      return NextResponse.json({ code: "forbidden_collection", message: "You can only add items to your own collections." }, { status: 403 });
    }
  }

  const { error } = await admin
    .from("user_bookmarks")
    .update({ collection_id: body.collectionId ?? null })
    .eq("id", body.id)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ code: "update_failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
