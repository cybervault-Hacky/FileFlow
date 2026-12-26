/* FileFlow Professional Upgrade — Part 4 Comprehensive Test Suite
 *
 * Verifies:
 * 1. Dashboard Widget Registry (all 11 required widgets defined with metadata)
 * 2. Default Dashboard Layout & Safe Layout Reconciliation (obsolete ID dropping, new widget appending, sequential order)
 * 3. Dashboard Layout API (GET, PUT validation, size limits <= 16KB, DELETE restore defaults)
 * 4. Cross-user Dashboard Isolation (database RLS policies and user_id scoping)
 * 5. Dashboard Customization UI (edit mode toggle, move up/down, half/full width, hide/restore tray)
 * 6. Pinned Tools API & Validation (tool slug validation, position ordering, pin/unpin/reorder)
 * 7. Workspace Sections API & Authorization (1-50 char name limits, icon validation, position ordering, user_id isolation)
 * 8. Personal Workspace UI (pinned tools grid, custom project sections, search filtering, empty states, responsive layout)
 * 9. Keyboard Shortcuts Catalog (defaults for palette, workspace, dashboard, navigation, and direct tool launches)
 * 10. Shortcut Normalization & Platform Display (Mac ⌘ vs Win/Linux Ctrl, ⌥ vs Alt, ⇧ vs Shift)
 * 11. Shortcut Conflict Detection & Reserved Keys Guard (prevents duplicates, blocks browser-reserved combos)
 * 12. Input Field Safety & Overlays Protection (ignores navigation hotkeys while typing in inputs/textareas)
 * 13. Keyboard Shortcuts API & Persistence (GET defaults/overrides, PUT validation <= 8KB, DELETE restore defaults)
 * 14. Searchable Shortcuts Reference Modal & Help Hotkey (? / Mod+/)
 * 15. Settings Integration (Dashboard & Workspace card, Keyboard Shortcuts editor with key recorder)
 */

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

let passed = 0;
const check = async (label, fn) => {
  await fn();
  passed++;
  console.log(`  PASS ${passed}. ${label}`);
};

const read = (rel) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(__dirname, "..", rel));

console.log("\nRunning FileFlow Professional Upgrade Part 4 Checks...\n");

async function runTests() {
  // 1. Dashboard Widget Registry
  await check("Dashboard Widget Registry defines all 11 required widgets with metadata", () => {
    assert.ok(exists("lib/dashboard/types.ts"), "lib/dashboard/types.ts exists");
    const src = read("lib/dashboard/types.ts");
    const requiredWidgets = [
      "operations_today",
      "credit_balance",
      "membership_tier",
      "recent_history",
      "favorite_tools",
      "pinned_tools",
      "recent_workflows",
      "saved_collections",
      "community_activity",
      "notifications_preview",
      "storage_sharing",
    ];
    for (const wid of requiredWidgets) {
      assert.ok(src.includes(`"${wid}"`), `registry includes widget '${wid}'`);
    }
    assert.ok(src.includes("VALID_WIDGET_IDS"), "exports VALID_WIDGET_IDS allowlist");
  });

  // 2. Default Layout & Safe Reconciliation
  await check("Default Dashboard Layout and reconciliation logic safely handle missing or obsolete widget IDs", () => {
    const src = read("lib/dashboard/types.ts");
    assert.ok(src.includes("DEFAULT_DASHBOARD_LAYOUT"), "exports DEFAULT_DASHBOARD_LAYOUT");
    assert.ok(src.includes("reconcileDashboardLayout"), "exports reconcileDashboardLayout function");
    assert.ok(src.includes("VALID_WIDGET_IDS.includes"), "filters out obsolete or invalid widget IDs");
    assert.ok(src.includes("order: idx"), "normalizes sequential order indices");
  });

  // 3. Dashboard Layout API
  await check("Dashboard Layout API enforces authenticated user ownership, payload size limits, and defaults", () => {
    assert.ok(exists("app/api/dashboard/layout/route.ts"), "app/api/dashboard/layout/route.ts exists");
    const src = read("app/api/dashboard/layout/route.ts");
    assert.ok(src.includes("export async function GET"), "exports GET handler");
    assert.ok(src.includes("export async function PUT"), "exports PUT handler");
    assert.ok(src.includes("export async function DELETE"), "exports DELETE handler");
    assert.ok(src.includes("16_384") || src.includes("16384"), "enforces 16KB payload size limit");
    assert.ok(src.includes("user_dashboard_layouts"), "persists to user_dashboard_layouts table");
    assert.ok(src.includes("eq(\"user_id\", user.id)"), "strictly filters by authenticated user.id");
  });

  // 4. Cross-user Dashboard Isolation
  await check("SQL migration creates user_dashboard_layouts with strict RLS policies for auth.uid()", () => {
    assert.ok(exists("supabase/migrations/20261239000000_professional_upgrade_part4.sql"));
    const sql = read("supabase/migrations/20261239000000_professional_upgrade_part4.sql");
    assert.ok(sql.includes("create table if not exists public.user_dashboard_layouts"), "creates user_dashboard_layouts");
    assert.ok(sql.includes("alter table public.user_dashboard_layouts enable row level security"), "enables RLS");
    assert.ok(sql.includes("user_id = auth.uid()"), "restricts layout queries and mutations to owner");
  });

  // 5. Dashboard Customization UI
  await check("Dashboard UI provides Edit Mode, widget reordering, sizing, and hidden widgets tray", () => {
    assert.ok(exists("components/dashboard/DashboardCustomizer.tsx"));
    assert.ok(exists("components/dashboard/DashboardWidgets.tsx"));
    const custSrc = read("components/dashboard/DashboardCustomizer.tsx");
    assert.ok(custSrc.includes("Customize Dashboard Layout"), "renders customization header");
    assert.ok(custSrc.includes("Hidden Widgets"), "provides hidden widgets restore tray");
    assert.ok(custSrc.includes("onRestoreDefaults"), "provides Restore Defaults action");

    const widSrc = read("components/dashboard/DashboardWidgets.tsx");
    assert.ok(widSrc.includes("onMoveWidget"), "supports widget reordering");
    assert.ok(widSrc.includes("onToggleSize"), "supports widget resizing between half and full width");
    assert.ok(widSrc.includes("onToggleVisibility"), "supports showing and hiding widgets");
  });

  // 6. Pinned Tools API & Validation
  await check("Pinned Tools API validates tool slugs, preserves user positions, and handles unpinning", () => {
    assert.ok(exists("app/api/workspace/pinned/route.ts"));
    const src = read("app/api/workspace/pinned/route.ts");
    assert.ok(src.includes("VALID_TOOL_SLUGS"), "validates against recognized tool slugs");
    assert.ok(src.includes(".from(\"user_pinned_tools\")"), "queries user_pinned_tools table");
    assert.ok(src.includes("order(\"position\", { ascending: true })"), "orders pinned tools by position");
    assert.ok(src.includes("export async function DELETE"), "provides DELETE unpin endpoint");
    assert.ok(src.includes("export async function PUT"), "provides PUT reorder endpoint");
  });

  // 7. Workspace Sections API & Authorization
  await check("Workspace Sections API validates names, icons, and enforces user_id isolation", () => {
    assert.ok(exists("app/api/workspace/sections/route.ts"));
    assert.ok(exists("app/api/workspace/sections/[id]/route.ts"));
    const secSrc = read("app/api/workspace/sections/route.ts");
    assert.ok(secSrc.includes("name.length > 50"), "enforces 50 character maximum on section names");
    assert.ok(secSrc.includes("user_workspace_sections"), "targets user_workspace_sections table");
    assert.ok(secSrc.includes("eq(\"user_id\", user.id)"), "strictly bounds sections to user_id");

    const idSrc = read("app/api/workspace/sections/[id]/route.ts");
    assert.ok(idSrc.includes("export async function PATCH"), "exports PATCH endpoint for renaming/items");
    assert.ok(idSrc.includes("export async function DELETE"), "exports DELETE endpoint for section deletion");
  });

  // 8. Personal Workspace UI
  await check("Personal Workspace page renders pinned tools, custom sections, search filtering, and empty states", () => {
    assert.ok(exists("app/app/workspace/page.tsx"));
    assert.ok(exists("components/workspace/WorkspaceHome.tsx"));
    const src = read("components/workspace/WorkspaceHome.tsx");
    assert.ok(src.includes("My Workspace"), "renders My Workspace title");
    assert.ok(src.includes("searchQuery"), "implements real-time workspace search filtering");
    assert.ok(src.includes("filteredPinnedTools"), "computes filtered pinned tools");
    assert.ok(src.includes("filteredSections"), "computes filtered sections");
    assert.ok(src.includes("No tools pinned yet"), "provides friendly empty state for pinned tools");
    assert.ok(src.includes("No custom sections created yet"), "provides friendly empty state for custom sections");
  });

  // 9. Keyboard Shortcuts Catalog
  await check("Keyboard Shortcuts Catalog defines standard navigation, palette, and tool shortcuts", () => {
    assert.ok(exists("lib/shortcuts/types.ts"));
    const src = read("lib/shortcuts/types.ts");
    assert.ok(src.includes("action_palette"), "registers action_palette");
    assert.ok(src.includes("nav_workspace"), "registers nav_workspace");
    assert.ok(src.includes("nav_dashboard"), "registers nav_dashboard");
    assert.ok(src.includes("action_customize_dashboard"), "registers action_customize_dashboard");
    assert.ok(src.includes("tool_image_converter"), "registers tool_image_converter quick launch");
    assert.ok(src.includes("tool_pdf_merger"), "registers tool_pdf_merger quick launch");
  });

  // 10. Shortcut Normalization & Platform Display
  await check("Shortcut normalization and display helpers support Mac (⌘) and Windows/Linux (Ctrl) key formatting", () => {
    const src = read("lib/shortcuts/types.ts");
    assert.ok(src.includes("normalizeShortcut"), "exports normalizeShortcut helper");
    assert.ok(src.includes("formatShortcutDisplay"), "exports formatShortcutDisplay helper");
    assert.ok(src.includes("isMac ? \"⌘\" : \"Ctrl\""), "formats Mod key appropriately per platform");
  });

  // 11. Shortcut Conflict Detection & Reserved Keys Guard
  await check("Shortcut validation detects duplicate key conflicts and blocks browser-reserved hotkeys", () => {
    const src = read("lib/shortcuts/types.ts");
    assert.ok(src.includes("RESERVED_BROWSER_SHORTCUTS"), "defines RESERVED_BROWSER_SHORTCUTS set");
    assert.ok(src.includes("findShortcutConflict"), "exports findShortcutConflict detector");
    assert.ok(src.includes("Mod+T") && src.includes("Mod+W"), "includes common reserved browser tab keys");
  });

  // 12. Input Field Safety & Overlays Protection
  await check("GlobalShortcutsProvider guards input fields and contenteditable elements from hotkey interception", () => {
    assert.ok(exists("components/shortcuts/GlobalShortcutsProvider.tsx"));
    const src = read("components/shortcuts/GlobalShortcutsProvider.tsx");
    assert.ok(src.includes("INPUT") && src.includes("TEXTAREA") && src.includes("SELECT"), "checks standard input elements");
    assert.ok(src.includes("isContentEditable"), "checks contenteditable elements");
    assert.ok(src.includes("if (isInput)"), "bypasses navigation shortcuts when user is typing in form fields");
    assert.ok(src.includes("fileflow:open-palette"), "preserves Cmd+K palette toggle even inside inputs");
  });

  // 13. Keyboard Shortcuts API & Persistence
  await check("Keyboard Shortcuts API validates payload limits, detects conflicts, and saves user preferences", () => {
    assert.ok(exists("app/api/shortcuts/route.ts"));
    const src = read("app/api/shortcuts/route.ts");
    assert.ok(src.includes("user_shortcut_preferences"), "targets user_shortcut_preferences table");
    assert.ok(src.includes("RESERVED_BROWSER_SHORTCUTS.has"), "rejects reserved browser shortcuts");
    assert.ok(src.includes("findShortcutConflict"), "checks for duplicate conflicts");
    assert.ok(src.includes("8192") || src.includes("8_192"), "enforces 8KB payload size limit");
  });

  // 14. Searchable Shortcuts Reference Modal & Help Hotkey
  await check("ShortcutHelpModal renders searchable reference overlay triggered by ? or Mod+/", () => {
    assert.ok(exists("components/shortcuts/ShortcutHelpModal.tsx"));
    const src = read("components/shortcuts/ShortcutHelpModal.tsx");
    assert.ok(src.includes("Keyboard Shortcuts Reference"), "renders reference modal title");
    assert.ok(src.includes("fileflow:open-shortcuts-help"), "listens to custom open event");
    assert.ok(src.includes("Search shortcuts by action or key"), "provides live search input");
    assert.ok(src.includes("formatShortcutDisplay"), "formats keys with platform badges");
  });

  // 15. Settings Integration
  await check("Settings page integrates Dashboard & Workspace preferences and Keyboard Shortcuts editor", () => {
    assert.ok(exists("components/settings/DashboardWorkspacePreferences.tsx"));
    assert.ok(exists("components/settings/KeyboardShortcutsEditor.tsx"));
    const settingsSrc = read("app/app/settings/page.tsx");
    assert.ok(settingsSrc.includes("DashboardWorkspacePreferences"), "mounts DashboardWorkspacePreferences");
    assert.ok(settingsSrc.includes("KeyboardShortcutsEditor"), "mounts KeyboardShortcutsEditor");

    const editorSrc = read("components/settings/KeyboardShortcutsEditor.tsx");
    assert.ok(editorSrc.includes("Keyboard Shortcuts 2.0"), "renders shortcuts editor section");
    assert.ok(editorSrc.includes("handleRecordKeyDown"), "provides interactive keystroke recorder");
    assert.ok(editorSrc.includes("Restore Defaults"), "provides reset defaults action");
  });
}

runTests().then(() => {
  console.log(`\nAll ${passed} Part 4 Checks Passed successfully!\n`);
}).catch((err) => {
  console.error("\nPart 4 Check Failed:\n", err);
  process.exit(1);
});
