import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { WORKSPACE_ICONS, type WorkspaceSection } from "@/lib/workspace/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/workspace/sections — list authenticated user's workspace sections */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { data, error } = await admin
    .from("user_workspace_sections")
    .select("id, user_id, name, icon, position, items, created_at, updated_at")
    .eq("user_id", user.id)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ code: "sections_fetch_failed" }, { status: 500 });
  }

  const sections: WorkspaceSection[] = (data ?? []).map((row: any) => ({
    id: row.id,
    userId: row.user_id,
    name: row.name,
    icon: row.icon || "folder",
    position: row.position ?? 0,
    items: Array.isArray(row.items) ? row.items : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  return NextResponse.json({ sections });
}

/** POST /api/workspace/sections — create a custom workspace section */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    icon?: string;
  };

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length < 1 || name.length > 50) {
    return NextResponse.json(
      { code: "invalid_name", message: "Section name must be between 1 and 50 characters." },
      { status: 400 }
    );
  }

  const icon =
    typeof body.icon === "string" && WORKSPACE_ICONS.includes(body.icon as any)
      ? body.icon
      : "folder";

  // Calculate next position
  const { count } = await admin
    .from("user_workspace_sections")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);

  const position = count ?? 0;

  const { data, error } = await admin
    .from("user_workspace_sections")
    .insert({
      user_id: user.id,
      name,
      icon,
      position,
      items: [],
    })
    .select("id, user_id, name, icon, position, items, created_at, updated_at")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { code: "section_create_failed", message: "Failed to create section." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    section: {
      id: data.id,
      userId: data.user_id,
      name: data.name,
      icon: data.icon,
      position: data.position,
      items: data.items,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    },
  });
}

/** PUT /api/workspace/sections — reorder sections */
export async function PUT(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as { sectionIds?: string[] };
  if (!Array.isArray(body.sectionIds)) {
    return NextResponse.json({ code: "invalid_payload" }, { status: 400 });
  }

  const ids = body.sectionIds.filter((id) => typeof id === "string");

  for (let i = 0; i < ids.length; i++) {
    await admin
      .from("user_workspace_sections")
      .update({ position: i, updated_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("id", ids[i]);
  }

  return NextResponse.json({ ok: true });
}
