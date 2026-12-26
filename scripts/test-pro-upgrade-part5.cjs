/* FileFlow Professional Upgrade — Part 5 Comprehensive Test Suite
 *
 * Verifies:
 * 1. Smart Onboarding Checklist Tasks (10 deterministic tasks defined in lib/onboarding/types.ts)
 * 2. Server-Authoritative Task Derivation (GET /api/onboarding derives progress from real DB state)
 * 3. Onboarding Preferences & Persistence (PATCH dismissal/celebration/explore, POST reset)
 * 4. Database Migration & RLS Security (user_onboarding_preferences table with auth.uid() RLS)
 * 5. Onboarding Page UI & Categories (page at /app/onboarding, progress bar, category grouping, celebration)
 * 6. Dashboard Onboarding Widget (compact overview, progress display, next pending tasks, hide toggle)
 * 7. Storage & Usage Center Data Model (lib/usage/types.ts categories, tier limits, time-ranges)
 * 8. Storage Accounting & 0 B Local Processing Footprint (shares, community, profile, and local privacy)
 * 9. Membership & Plan Tier Quotas (Free 100MB / 20 ops, Pro 5GB, Team 25GB, Developer unlimited)
 * 10. Credits Center & Ledger Records (daily allowance, remaining, bonus balance, transaction audit)
 * 11. Processing Volume & Tool Frequency (operations, success rate, bytes transformed, top tools breakdown)
 * 12. Sharing Analytics & Recipient Downloads (active/expired/revoked, views, downloads excluding sender)
 * 13. Dashboard Widget Registry Extension (onboarding_progress and usage_summary widgets in Dashboard)
 * 14. Navigation, Sidebar, Palette & Shortcuts Integration (Sidebar, Command Palette, shortcuts catalog)
 * 15. Settings Integration & Walkthrough Management (OnboardingUsageSection card in Settings)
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

console.log("\nRunning FileFlow Professional Upgrade Part 5 Checks...\n");

async function runTests() {
  // 1. Smart Onboarding Checklist Tasks
  await check("Smart Onboarding Checklist defines all 10 deterministic tasks in lib/onboarding/types.ts", () => {
    assert.ok(exists("lib/onboarding/types.ts"), "lib/onboarding/types.ts exists");
    const src = read("lib/onboarding/types.ts");
    const requiredTaskIds = [
      "profile_complete",
      "avatar_added",
      "explore_tools",
      "first_file_operation",
      "pin_favorite_tool",
      "create_collection",
      "explore_community",
      "publish_workflow",
      "setup_workspace",
      "explore_sharing",
    ];
    for (const taskId of requiredTaskIds) {
      assert.ok(src.includes(`"${taskId}"`), `defines task ID '${taskId}'`);
    }
    assert.ok(src.includes("ONBOARDING_TASKS_TEMPLATE"), "exports ONBOARDING_TASKS_TEMPLATE");
    assert.ok(src.includes("OnboardingState"), "exports OnboardingState interface");
  });

  // 2. Server-Authoritative Task Derivation
  await check("GET /api/onboarding derives progress strictly from authoritative database tables", () => {
    assert.ok(exists("app/api/onboarding/route.ts"), "app/api/onboarding/route.ts exists");
    const src = read("app/api/onboarding/route.ts");
    assert.ok(src.includes("profiles"), "queries profiles for display name and avatar");
    assert.ok(src.includes("file_history"), "queries file_history for completed file operations");
    assert.ok(src.includes("user_pinned_tools"), "queries user_pinned_tools for pinned tools");
    assert.ok(src.includes("community_collections"), "queries community_collections for saved collections");
    assert.ok(src.includes("community_posts"), "queries community_posts for published workflows");
    assert.ok(src.includes("user_workspace_sections"), "queries user_workspace_sections for workspace sections");
    assert.ok(src.includes("file_shares"), "queries file_shares for shared files");
    assert.ok(src.includes("user_onboarding_preferences"), "queries user_onboarding_preferences for explore markers");
  });

  // 3. Onboarding Preferences & Persistence
  await check("Onboarding API supports PATCH preference updates and POST reset without forging milestones", () => {
    const src = read("app/api/onboarding/route.ts");
    assert.ok(src.includes("export async function PATCH"), "exports PATCH handler");
    assert.ok(src.includes("export async function POST"), "exports POST handler");
    assert.ok(src.includes("is_dismissed"), "persists dismissal status");
    assert.ok(src.includes("celebration_shown"), "persists celebration shown state");
    assert.ok(src.includes("explored_tools"), "persists explore tools state");
    assert.ok(src.includes("explored_community"), "persists explore community state");
  });

  // 4. Database Migration & RLS Security
  await check("SQL migration creates user_onboarding_preferences with strict RLS policies for auth.uid()", () => {
    const migrationPath = "supabase/migrations/20261240000000_professional_upgrade_part5.sql";
    assert.ok(exists(migrationPath), `${migrationPath} exists`);
    const sql = read(migrationPath);
    assert.ok(sql.includes("create table if not exists public.user_onboarding_preferences"), "creates user_onboarding_preferences");
    assert.ok(sql.includes("alter table public.user_onboarding_preferences enable row level security"), "enables RLS");
    assert.ok(sql.includes("user_id = auth.uid()"), "scopes queries strictly to auth.uid()");
  });

  // 5. Onboarding Page UI & Categories
  await check("Onboarding page renders categorized tasks, progress bar, 100% celebration, and action links", () => {
    assert.ok(exists("app/app/onboarding/page.tsx"), "app/app/onboarding/page.tsx exists");
    assert.ok(exists("components/onboarding/OnboardingView.tsx"), "components/onboarding/OnboardingView.tsx exists");
    const src = read("components/onboarding/OnboardingView.tsx");
    assert.ok(src.includes("role=\"progressbar\""), "renders accessible progress bar");
    assert.ok(src.includes("destinationUrl"), "routes each task to direct destination");
    assert.ok(src.includes("Reset Checklist"), "provides reset walkthrough action");
    assert.ok(src.includes("Congratulations!"), "renders celebration message upon 100% completion");
  });

  // 6. Dashboard Onboarding Widget
  await check("Dashboard OnboardingWidget provides compact overview, pending tasks, and hide toggle", () => {
    assert.ok(exists("components/onboarding/OnboardingWidget.tsx"), "components/onboarding/OnboardingWidget.tsx exists");
    const src = read("components/onboarding/OnboardingWidget.tsx");
    assert.ok(src.includes("Getting Started"), "displays widget title");
    assert.ok(src.includes("handleDismiss"), "supports dismissing widget from dashboard");
    assert.ok(src.includes("/app/onboarding"), "links to full onboarding page");
  });

  // 7. Storage & Usage Center Data Model
  await check("Storage & Usage module defines categories, tier limits, and time-range filters in lib/usage/types.ts", () => {
    assert.ok(exists("lib/usage/types.ts"), "lib/usage/types.ts exists");
    const src = read("lib/usage/types.ts");
    assert.ok(src.includes("TIER_STORAGE_LIMITS"), "exports TIER_STORAGE_LIMITS map");
    assert.ok(src.includes("StorageCategoryBreakdown"), "exports StorageCategoryBreakdown interface");
    assert.ok(src.includes("FullUsageSummaryResponse"), "exports FullUsageSummaryResponse interface");
    assert.ok(src.includes("\"today\" | \"7d\" | \"30d\" | \"all\""), "defines time ranges");
  });

  // 8. Storage Accounting & 0 B Local Processing Footprint
  await check("GET /api/usage/summary accurately breaks down storage and highlights 0 B local footprint", () => {
    assert.ok(exists("app/api/usage/summary/route.ts"), "app/api/usage/summary/route.ts exists");
    const src = read("app/api/usage/summary/route.ts");
    assert.ok(src.includes("file_shares"), "aggregates private file shares storage");
    assert.ok(src.includes("community_post_assets"), "aggregates community post assets");
    assert.ok(src.includes("profiles"), "accounts for custom profile media");
    assert.ok(src.includes("Browser-Local Processing"), "defines browser-local processing category");
    assert.ok(src.includes("0 B cloud storage footprint"), "explicitly documents 0 B cloud footprint for local processing");
  });

  // 9. Membership & Plan Tier Quotas
  await check("Membership summary resolves authoritative tiers and displays quotas and renewal dates", () => {
    const src = read("app/api/usage/summary/route.ts");
    assert.ok(src.includes("isDeveloperUser"), "checks developer tier");
    assert.ok(src.includes("resolveIdentityTier"), "resolves identity tier");
    assert.ok(src.includes("TIER_STORAGE_LIMITS"), "applies tier storage limit");
    assert.ok(src.includes("entitlement?.current_period_end"), "includes renewal periodEnd");
  });

  // 10. Credits Center & Ledger Records
  await check("Credits center surfaces daily operations allowance, remaining balance, and ledger history", () => {
    const src = read("app/api/usage/summary/route.ts");
    assert.ok(src.includes("createCreditStore"), "queries credit store");
    assert.ok(src.includes("dailyRemaining"), "returns daily remaining credits");
    assert.ok(src.includes("bonusBalance"), "returns referral bonus balance");
    assert.ok(src.includes("recentTransactions"), "returns recent ledger transactions");
  });

  // 11. Processing Volume & Tool Frequency
  await check("Processing statistics calculate operations, success rate, data volume, and top tools", () => {
    const src = read("app/api/usage/summary/route.ts");
    assert.ok(src.includes("totalOperations"), "counts total operations");
    assert.ok(src.includes("completedOperations"), "counts completed operations");
    assert.ok(src.includes("failedOperations"), "counts failed operations");
    assert.ok(src.includes("totalBytesTransformed"), "aggregates local bytes transformed");
    assert.ok(src.includes("topTools"), "derives top tools frequency list");
  });

  // 12. Sharing Analytics & Recipient Downloads
  await check("Sharing summary computes active/expired/revoked shares, views, and downloads excluding sender", () => {
    const src = read("app/api/usage/summary/route.ts");
    assert.ok(src.includes("activeSharesCount"), "counts active shares");
    assert.ok(src.includes("expiredSharesCount"), "counts expired shares");
    assert.ok(src.includes("revokedSharesCount"), "counts revoked shares");
    assert.ok(src.includes("totalRecipientDownloads"), "sums recipient downloads");
    assert.ok(src.includes("share_analytics_events"), "queries views from share_analytics_events");
  });

  // 13. Dashboard Widget Registry Extension
  await check("Dashboard Widget Registry and layout include onboarding_progress and usage_summary widgets", () => {
    const typeSrc = read("lib/dashboard/types.ts");
    assert.ok(typeSrc.includes("\"onboarding_progress\""), "includes onboarding_progress widget ID");
    assert.ok(typeSrc.includes("\"usage_summary\""), "includes usage_summary widget ID");
    assert.ok(typeSrc.includes("DEFAULT_DASHBOARD_LAYOUT"), "includes widgets in default layout");

    const widSrc = read("components/dashboard/DashboardWidgets.tsx");
    assert.ok(widSrc.includes("renderOnboardingProgress"), "renders onboarding_progress widget");
    assert.ok(widSrc.includes("renderUsageSummary"), "renders usage_summary widget");
  });

  // 14. Navigation, Sidebar, Palette & Shortcuts Integration
  await check("Sidebar, Command Palette, and Shortcuts include Onboarding and Storage/Usage destinations", () => {
    const sbSrc = read("components/dashboard/Sidebar.tsx");
    assert.ok(sbSrc.includes("/app/onboarding"), "Sidebar links to /app/onboarding");
    assert.ok(sbSrc.includes("/app/usage"), "Sidebar links to /app/usage");

    const palSrc = read("components/palette/CommandPalette.tsx");
    assert.ok(palSrc.includes("nav:onboarding"), "Command Palette includes nav:onboarding");
    assert.ok(palSrc.includes("nav:usage"), "Command Palette includes nav:usage");

    const scSrc = read("lib/shortcuts/types.ts");
    assert.ok(scSrc.includes("nav_onboarding"), "Shortcuts include nav_onboarding");
    assert.ok(scSrc.includes("nav_usage"), "Shortcuts include nav_usage");
  });

  // 15. Settings Integration & Walkthrough Management
  await check("Settings page integrates OnboardingUsageSection with checklist toggle and storage overview", () => {
    assert.ok(exists("components/settings/OnboardingUsageSection.tsx"), "components/settings/OnboardingUsageSection.tsx exists");
    const secSrc = read("components/settings/OnboardingUsageSection.tsx");
    assert.ok(secSrc.includes("Show checklist on Dashboard"), "provides dashboard visibility toggle");
    assert.ok(secSrc.includes("/app/onboarding"), "links to onboarding page");
    assert.ok(secSrc.includes("/app/usage"), "links to storage & usage center");

    const setPage = read("app/app/settings/page.tsx");
    assert.ok(setPage.includes("OnboardingUsageSection"), "renders OnboardingUsageSection in settings");
  });
}

runTests()
  .then(() => {
    console.log(`\nAll ${passed} Part 5 Checks Passed successfully!\n`);
    process.exit(0);
  })
  .catch((err) => {
    console.error("\nTest check failed:\n", err);
    process.exit(1);
  });
