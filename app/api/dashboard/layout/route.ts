import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  DEFAULT_DASHBOARD_LAYOUT,
  VALID_WIDGET_IDS,
  reconcileDashboardLayout,
  type DashboardWidgetConfig,
  type DashboardWidgetId,
  type WidgetSize,
} from "@/lib/dashboard/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/dashboard/layout — retrieve authenticated user's customized dashboard layout */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "dashboard_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "dashboard_not_configured" }, { status: 503 });

  const { data, error } = await admin
    .from("user_dashboard_layouts")
    .select("widgets, updated_at")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error && error.code !== "PGRST116") {
    return NextResponse.json({ code: "layout_fetch_failed" }, { status: 500 });
  }

  const layout = data?.widgets
    ? reconcileDashboardLayout(data.widgets)
    : [...DEFAULT_DASHBOARD_LAYOUT];

  return NextResponse.json({
    layout,
    updatedAt: data?.updated_at ?? null,
    isDefault: !data?.widgets,
  });
}

/** PUT /api/dashboard/layout — save authenticated user's customized dashboard layout */
export async function PUT(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "dashboard_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "dashboard_not_configured" }, { status: 503 });

  let body: unknown;
  try {
    const rawText = await request.text();
    if (rawText.length > 16_384) {
      return NextResponse.json(
        { code: "payload_too_large", message: "Layout payload exceeds 16KB limit." },
        { status: 413 }
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { code: "invalid_json", message: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  if (!body || typeof body !== "object" || !Array.isArray((body as { widgets?: unknown }).widgets)) {
    return NextResponse.json(
      { code: "invalid_layout", message: "Payload must contain a 'widgets' array." },
      { status: 400 }
    );
  }

  const rawWidgets = (body as { widgets: unknown[] }).widgets;

  // Validate each item
  const validated: DashboardWidgetConfig[] = [];
  const seenIds = new Set<DashboardWidgetId>();

  for (const item of rawWidgets) {
    if (!item || typeof item !== "object") continue;
    const { id, visible, size } = item as { id?: unknown; visible?: unknown; size?: unknown };

    if (typeof id !== "string" || !VALID_WIDGET_IDS.includes(id as DashboardWidgetId)) {
      return NextResponse.json(
        { code: "invalid_widget_id", message: `Invalid widget identifier: '${id}'` },
        { status: 400 }
      );
    }

    const widgetId = id as DashboardWidgetId;
    if (seenIds.has(widgetId)) continue; // ignore duplicate entries
    seenIds.add(widgetId);

    const isVisible = typeof visible === "boolean" ? visible : true;
    const widgetSize: WidgetSize = size === "full" ? "full" : "half";

    validated.push({
      id: widgetId,
      visible: isVisible,
      size: widgetSize,
      order: validated.length,
    });
  }

  // Ensure all registered widgets are present through reconciliation
  const reconciled = reconcileDashboardLayout(validated);

  const now = new Date().toISOString();
  const { error: upsertErr } = await admin.from("user_dashboard_layouts").upsert(
    {
      user_id: user.id,
      widgets: reconciled,
      updated_at: now,
    },
    { onConflict: "user_id" }
  );

  if (upsertErr) {
    return NextResponse.json(
      { code: "layout_save_failed", message: "Failed to persist dashboard layout." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    layout: reconciled,
    updatedAt: now,
  });
}

/** DELETE /api/dashboard/layout — restore default layout for authenticated user */
export async function DELETE() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "dashboard_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "dashboard_not_configured" }, { status: 503 });

  await admin.from("user_dashboard_layouts").delete().eq("user_id", user.id);

  return NextResponse.json({
    ok: true,
    layout: [...DEFAULT_DASHBOARD_LAYOUT],
    isDefault: true,
  });
}
