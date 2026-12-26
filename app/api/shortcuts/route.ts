import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  DEFAULT_SHORTCUTS,
  RESERVED_BROWSER_SHORTCUTS,
  normalizeShortcut,
  findShortcutConflict,
} from "@/lib/shortcuts/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/shortcuts — retrieve authenticated user's shortcut preferences */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "shortcuts_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "shortcuts_not_configured" }, { status: 503 });

  const { data } = await admin
    .from("user_shortcut_preferences")
    .select("shortcuts, updated_at")
    .eq("user_id", user.id)
    .maybeSingle();

  const custom = (data?.shortcuts && typeof data.shortcuts === "object") ? data.shortcuts : {};

  // Build full map combining defaults with user overrides
  const shortcuts: Record<string, string> = {};
  for (const def of DEFAULT_SHORTCUTS) {
    shortcuts[def.id] = custom[def.id] ?? def.defaultKeys;
  }

  return NextResponse.json({
    shortcuts,
    isCustom: Object.keys(custom).length > 0,
    updatedAt: data?.updated_at ?? null,
  });
}

/** PUT /api/shortcuts — save authenticated user's customized shortcuts */
export async function PUT(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "shortcuts_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "shortcuts_not_configured" }, { status: 503 });

  let body: unknown;
  try {
    const rawText = await request.text();
    if (rawText.length > 8192) {
      return NextResponse.json(
        { code: "payload_too_large", message: "Shortcut configuration exceeds 8KB limit." },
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

  const rawShortcuts = (body as { shortcuts?: Record<string, string> })?.shortcuts;
  if (!rawShortcuts || typeof rawShortcuts !== "object") {
    return NextResponse.json(
      { code: "invalid_payload", message: "Must provide a 'shortcuts' object." },
      { status: 400 }
    );
  }

  const validDefMap = new Map(DEFAULT_SHORTCUTS.map((d) => [d.id, d]));
  const validatedOverrides: Record<string, string> = {};

  // Validate each entry
  for (const [id, combo] of Object.entries(rawShortcuts)) {
    const def = validDefMap.get(id);
    if (!def) continue; // ignore unknown shortcut IDs
    if (!def.customizable) continue; // cannot customize fixed shortcuts like Mod+K

    if (typeof combo !== "string") continue;
    const normalized = normalizeShortcut(combo);

    // Guard against reserved shortcuts
    if (RESERVED_BROWSER_SHORTCUTS.has(normalized)) {
      return NextResponse.json(
        {
          code: "reserved_shortcut",
          message: `'${combo}' is reserved by the browser or operating system.`,
        },
        { status: 400 }
      );
    }

    // Check for duplicate conflicts
    const conflict = findShortcutConflict(id, normalized, validatedOverrides);
    if (conflict) {
      return NextResponse.json(
        {
          code: "shortcut_conflict",
          message: `Shortcut '${combo}' is already assigned to '${conflict.conflictingTitle}'.`,
        },
        { status: 400 }
      );
    }

    validatedOverrides[id] = normalized;
  }

  const now = new Date().toISOString();
  const { error } = await admin.from("user_shortcut_preferences").upsert(
    {
      user_id: user.id,
      shortcuts: validatedOverrides,
      updated_at: now,
    },
    { onConflict: "user_id" }
  );

  if (error) {
    return NextResponse.json(
      { code: "save_failed", message: "Failed to persist shortcut preferences." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    shortcuts: validatedOverrides,
    updatedAt: now,
  });
}

/** DELETE /api/shortcuts — restore all shortcuts to factory defaults */
export async function DELETE() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "shortcuts_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "shortcuts_not_configured" }, { status: 503 });

  await admin.from("user_shortcut_preferences").delete().eq("user_id", user.id);

  const defaults: Record<string, string> = {};
  for (const def of DEFAULT_SHORTCUTS) {
    defaults[def.id] = def.defaultKeys;
  }

  return NextResponse.json({
    ok: true,
    shortcuts: defaults,
    isDefault: true,
  });
}
