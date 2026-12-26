import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { VALID_TOOL_SLUGS, DEFAULT_PINNED_TOOLS } from "@/lib/workspace/types";
import type { ToolSlug } from "@/lib/tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/workspace/pinned — list user's pinned tools ordered by position */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { data, error } = await admin
    .from("user_pinned_tools")
    .select("tool_slug, position")
    .eq("user_id", user.id)
    .order("position", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ code: "pinned_fetch_failed" }, { status: 500 });
  }

  const pinnedSlugs = (data ?? [])
    .map((r: { tool_slug: string }) => r.tool_slug)
    .filter((slug: string) => VALID_TOOL_SLUGS.has(slug));

  return NextResponse.json({
    pinned: pinnedSlugs.length > 0 ? pinnedSlugs : [...DEFAULT_PINNED_TOOLS],
    isCustom: pinnedSlugs.length > 0,
  });
}

/** POST /api/workspace/pinned — pin a new tool */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as { toolSlug?: string };
  const toolSlug = body.toolSlug?.trim().toLowerCase();

  if (!toolSlug || !VALID_TOOL_SLUGS.has(toolSlug)) {
    return NextResponse.json(
      { code: "invalid_tool", message: "Tool identifier is not recognized." },
      { status: 400 }
    );
  }

  // Count current pinned tools to assign position
  const { count } = await admin
    .from("user_pinned_tools")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);

  const position = count ?? 0;

  const { error } = await admin.from("user_pinned_tools").upsert(
    {
      user_id: user.id,
      tool_slug: toolSlug,
      position,
    },
    { onConflict: "user_id,tool_slug" }
  );

  if (error) {
    return NextResponse.json({ code: "pin_failed", message: "Failed to pin tool." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, toolSlug });
}

/** PUT /api/workspace/pinned — reorder all pinned tools */
export async function PUT(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as { toolSlugs?: string[] };
  if (!Array.isArray(body.toolSlugs)) {
    return NextResponse.json({ code: "invalid_payload" }, { status: 400 });
  }

  const validSlugs = body.toolSlugs.filter((s) => typeof s === "string" && VALID_TOOL_SLUGS.has(s));

  // Batch update positions
  for (let i = 0; i < validSlugs.length; i++) {
    await admin
      .from("user_pinned_tools")
      .update({ position: i })
      .eq("user_id", user.id)
      .eq("tool_slug", validSlugs[i]);
  }

  return NextResponse.json({ ok: true, pinned: validSlugs });
}

/** DELETE /api/workspace/pinned — unpin a tool */
export async function DELETE(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const url = new URL(request.url);
  const toolSlug = url.searchParams.get("toolSlug")?.trim().toLowerCase();

  if (!toolSlug) {
    return NextResponse.json({ code: "missing_tool_slug" }, { status: 400 });
  }

  await admin
    .from("user_pinned_tools")
    .delete()
    .eq("user_id", user.id)
    .eq("tool_slug", toolSlug);

  return NextResponse.json({ ok: true, unpinned: toolSlug });
}
