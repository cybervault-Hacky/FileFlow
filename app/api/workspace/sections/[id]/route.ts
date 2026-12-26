import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { WORKSPACE_ICONS, type WorkspaceItem } from "@/lib/workspace/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PATCH /api/workspace/sections/:id — rename, change icon, or update items of a section */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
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
    items?: WorkspaceItem[];
  };

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length < 1 || name.length > 50) {
      return NextResponse.json(
        { code: "invalid_name", message: "Section name must be between 1 and 50 characters." },
        { status: 400 }
      );
    }
    patch.name = name;
  }

  if (body.icon !== undefined) {
    patch.icon =
      typeof body.icon === "string" && WORKSPACE_ICONS.includes(body.icon as any)
        ? body.icon
        : "folder";
  }

  if (body.items !== undefined) {
    if (!Array.isArray(body.items)) {
      return NextResponse.json(
        { code: "invalid_items", message: "Items must be an array." },
        { status: 400 }
      );
    }
    // Limit to 50 items per section to prevent abuse
    if (body.items.length > 50) {
      return NextResponse.json(
        { code: "items_limit_exceeded", message: "A section can hold up to 50 items." },
        { status: 400 }
      );
    }
    patch.items = body.items;
  }

  const { data, error } = await admin
    .from("user_workspace_sections")
    .update(patch)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id, user_id, name, icon, position, items, created_at, updated_at")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { code: "section_update_failed", message: "Section not found or unauthorized." },
      { status: 404 }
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

/** DELETE /api/workspace/sections/:id — delete a custom workspace section */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "workspace_not_configured" }, { status: 503 });

  const { error } = await admin
    .from("user_workspace_sections")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json(
      { code: "section_delete_failed", message: "Failed to delete section." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, id });
}
