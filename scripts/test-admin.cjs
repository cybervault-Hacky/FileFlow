/* Developer Control Center checks: server-side authorization on every
   route, atomic audited RPCs, paid-subscription protection, protected
   Developer account, restriction enforcement, genuine stats plumbing,
   migration lockdown, and no privileged material in client code. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("  PASS", name);
}

const v = require(path.join(__dirname, "..", ".test-build-admin", "validate.js"));

check("validation helpers: tiers, reasons, durations, expiry, pages, filters", () => {
  assert.equal(v.parseGrantTier("pro"), "pro");
  assert.equal(v.parseGrantTier("team"), "team");
  assert.equal(v.parseGrantTier("developer"), null);
  assert.equal(v.parseGrantTier("free"), null);
  assert.equal(v.parseRestrictionKind("banned"), "banned");
  assert.equal(v.parseRestrictionKind("delete"), null);
  assert.equal(v.sanitizeReason("  too   many  spaces "), "too many spaces");
  assert.equal(v.sanitizeReason("   "), null);
  assert.equal(v.sanitizeReason("x".repeat(600)).length, 500);
  assert.equal(v.parseDurationDays(30), 30);
  assert.equal(v.parseDurationDays(0), null);
  assert.equal(v.parseDurationDays(3651), null);
  assert.equal(v.parseDurationDays(undefined), undefined);
  const now = new Date("2026-12-26T00:00:00Z");
  assert.equal(v.parseExpiry("2026-12-25T00:00:00Z", now), null, "past expiry invalid");
  assert.equal(v.parseExpiry("2026-12-27T00:00:00.000Z", now), "2026-12-27T00:00:00.000Z");
  assert.deepEqual(v.resolveGrantExpiry({}, now), { expiresAt: null });
  assert.deepEqual(v.resolveGrantExpiry({ durationDays: 30 }, now), { expiresAt: "2027-01-25T00:00:00.000Z" });
  assert.equal(v.resolveGrantExpiry({ durationDays: 0 }, now).error, "invalid_duration");
  assert.equal(v.resolveGrantExpiry({ expiresAt: "not-a-date" }, now).error, "invalid_expiry");
  assert.deepEqual(v.parsePageParams({ page: "3", pageSize: "50" }), { page: 3, pageSize: 50 });
  assert.deepEqual(v.parsePageParams({ page: "-2", pageSize: "999" }), { page: 1, pageSize: 100 });
  const f = v.parseUserListFilters({ search: "  qa  ", tier: "pro", verified: "bogus", restriction: "banned", sort: "oldest" });
  assert.deepEqual(f, { search: "qa", tier: "pro", verified: "all", restriction: "banned", sort: "oldest" });
  assert.ok(v.isUuid("11111111-1111-4111-8111-111111111111"));
  assert.ok(!v.isUuid("developer"));
  for (const code of ["developer_required", "protected_developer_account", "paid_subscription_protected", "reason_required", "account_restricted"]) {
    assert.ok(typeof v.ADMIN_MESSAGES[code] === "string" && v.ADMIN_MESSAGES[code].length > 8, code);
  }
});

const ROUTES = [
  "app/api/admin/overview/route.ts",
  "app/api/admin/analytics/route.ts",
  "app/api/admin/users/route.ts",
  "app/api/admin/users/[id]/route.ts",
  "app/api/admin/memberships/route.ts",
  "app/api/admin/memberships/revoke/route.ts",
  "app/api/admin/moderation/route.ts",
  "app/api/admin/moderation/restrict/route.ts",
  "app/api/admin/moderation/lift/route.ts",
  "app/api/admin/audit-logs/route.ts",
];

check("every admin route independently requires the server-verified Developer", () => {
  for (const rel of ROUTES) {
    const src = read(rel);
    assert.ok(src.includes("requireControlCenterDeveloper()"), rel + " gates on the Developer resolver");
    assert.ok(!src.includes("getSupabaseAdminClient") || src.includes("@/lib/admin/server"), rel);
  }
  const server = read("lib/admin/server.ts");
  assert.ok(server.includes("isDeveloperUser(admin, user.id, user.email)"), "session user + trusted resolver");
  assert.ok(server.includes('adminError("developer_required", 403)'), "403 for non-developers");
  assert.ok(!server.includes("body"), "caller identity never read from request body");
});

check("mutations run only through audited atomic RPCs as the session developer", () => {
  assert.ok(read("app/api/admin/memberships/route.ts").includes('rpc("ff_admin_grant_membership"'));
  assert.ok(read("app/api/admin/memberships/route.ts").includes("p_actor: ctx.userId"), "actor is the session developer, never the body");
  assert.ok(read("app/api/admin/memberships/revoke/route.ts").includes('rpc("ff_admin_revoke_membership"'));
  assert.ok(read("app/api/admin/moderation/restrict/route.ts").includes('rpc("ff_admin_restrict_account"'));
  assert.ok(read("app/api/admin/moderation/lift/route.ts").includes('rpc("ff_admin_lift_restriction"'));
  assert.ok(read("app/api/admin/overview/route.ts").includes('rpc("ff_admin_stats"'));
  assert.ok(read("app/api/admin/users/route.ts").includes('rpc("ff_admin_users"'));
  assert.ok(read("app/api/admin/users/[id]/route.ts").includes('rpc("ff_admin_user_detail"'));
});

check("migration locks admin tables down and re-verifies inside SQL", () => {
  const mig = read("supabase/migrations/20261229000000_developer_control_center.sql");
  for (const t of ["admin_membership_grants", "account_restrictions", "admin_audit_logs"]) {
    assert.ok(mig.includes(`create table if not exists public.${t}`), t);
    assert.ok(mig.includes(`alter table public.${t} enable row level security`), t + " RLS");
  }
  assert.ok(!mig.includes("create policy"), "zero client policies");
  assert.ok(mig.includes("revoke all on public.admin_membership_grants, public.account_restrictions"), "client grants revoked");
  assert.ok(mig.includes("grant select, insert, update, delete on public.admin_membership_grants"), "service_role only");
  assert.ok(mig.includes("paid_subscription_protected"), "paid protection in SQL");
  assert.ok(mig.includes("protected_developer_account"), "developer protection in SQL");
  assert.ok(mig.includes("developer_required"), "actor re-verified in SQL");
  assert.ok(mig.includes("insert into public.admin_audit_logs"), "audit writes inside mutation RPCs");
  assert.ok(mig.includes("ff_admin_resolved_tier"), "precedence resolver");
  assert.ok(mig.includes("revoke all on function public.ff_admin_grant_membership"), "RPCs locked to service_role");
  assert.ok(!mig.includes('from("plan_entitlements").insert') && !mig.includes("insert into public.plan_entitlements"), "no fabricated entitlements");
  assert.ok(!mig.includes("insert into public.payments"), "no fabricated payments");
});

check("resolver precedence: developer > paid > manual grant > free; social batch mirrors it", () => {
  const resolve = read("lib/membership/resolve.ts");
  assert.ok(resolve.includes("admin_membership_grants"), "manual grants consulted");
  const paidIdx = resolve.indexOf('paidTier !== "free"');
  const grantIdx = resolve.indexOf("admin_membership_grants");
  assert.ok(paidIdx > -1 && grantIdx > paidIdx, "paid wins before manual grant is consulted");
  const friends = read("lib/social/friends.ts");
  assert.ok(friends.includes("admin_membership_grants"), "friends/chat tier shaping includes manual grants");
  assert.ok(friends.includes('tierByUser.set(devId, "developer")'), "developer override still applied last");
});

check("manual grants unlock unlimited ops in usage + credits routes (paid path intact)", () => {
  for (const rel of ["app/api/credits/reserve/route.ts", "app/api/credits/quote/route.ts"]) {
    const src = read(rel);
    assert.ok(src.includes("getActiveManualGrantTier"), rel);
    assert.ok(src.includes("effectivePlan(entitlement"), rel + " paid check preserved");
    assert.ok(src.includes("unlimited: true"), rel);
  }
  const usage = read("app/api/usage/route.ts");
  assert.ok(usage.includes("resolveIdentityTier"), "usage identity via full resolver");
  assert.ok(usage.includes("resolvedTier"), "manual tier flows into identity");
});

check("restrictions block protected operations server-side", () => {
  for (const rel of [
    "app/api/usage/route.ts",
    "app/api/credits/reserve/route.ts",
    "app/api/credits/quote/route.ts",
    "app/api/credits/settle/route.ts",
    "app/api/credits/refund/route.ts",
    "app/api/redeem/claim/route.ts",
  ]) {
    const src = read(rel);
    assert.ok(src.includes("getActiveRestriction") || src.includes("restrictionBlockedResponse"), rel);
  }
  const redeem = read("app/api/redeem/claim/route.ts");
  assert.ok(redeem.includes('"account_restricted"'), "redeem claim blocked while restricted");
  const guard = read("components/dashboard/AuthGuard.tsx");
  assert.ok(guard.includes("restriction"), "dashboard shows restriction screen from server payload");
  assert.ok(guard.includes("fetchUsageStatus"), "restriction sourced from /api/usage");
});

check("Control Center UI: developer-only nav, denied state, tabs, confirms, no secrets", () => {
  const sidebar = read("components/dashboard/Sidebar.tsx");
  assert.ok(sidebar.includes('membership.tier === "developer"'), "nav link gated on server-resolved tier");
  assert.ok(sidebar.includes("/app/developer"), "nav href");
  const ui = read("components/admin/DeveloperControlCenter.tsx");
  for (const needle of ["Overview", "Users", "Memberships", "Moderation", "Analytics", "Audit Logs"]) {
    assert.ok(ui.includes(`"${needle}"`) || ui.includes(`>${needle}<`) || ui.includes(`label: "${needle}"`) || ui.includes(`"${needle}`), needle);
  }
  assert.ok(ui.includes("Developer access required"), "403 denied screen");
  assert.ok(ui.includes("/api/admin/overview"), "data only via admin API");
  assert.ok(ui.includes("Confirm grant") && ui.includes("Confirm ban"), "two-step confirmation for sensitive actions");
  assert.ok(ui.includes("is_developer"), "protected developer handled in UI");
  assert.ok(!ui.includes("getSupabaseAdminClient") && !ui.includes("SERVICE_ROLE"), "no service-role material in client bundle");
  const page = read("app/app/developer/page.tsx");
  assert.ok(page.includes("DeveloperControlCenter"), "dedicated page route");
  assert.ok(read("lib/supabase/routes.ts").includes("/app/developer"), "route protected by middleware/AuthGuard");
});

check("stats are genuine: overview RPC counts real tables, UI renders them directly", () => {
  const mig = read("supabase/migrations/20261229000000_developer_control_center.sql");
  for (const needle of ["from auth.users", "email_confirmed_at is not null", "from public.usage_records", "from public.credit_ledger", "referral_reward", "registrations", "top_tools"]) {
    assert.ok(mig.includes(needle), needle);
  }
  const ui = read("components/admin/DeveloperControlCenter.tsx");
  assert.ok(ui.includes("stats.registrations_30d") && ui.includes("stats.top_tools"), "charts fed by RPC series");
  assert.ok(!/Math\.random/.test(ui), "no fabricated numbers in UI");
});

check("real-data only: failures show retryable unavailable states, never fabricated values", () => {
  const ui = read("components/admin/DeveloperControlCenter.tsx");
  assert.ok(ui.includes("setLoadFailed"), "overview failure leaves the spinner for an honest error state");
  assert.ok(ui.includes("TabErrorCard"), "per-tab unavailable cards");
  assert.ok(ui.includes("unavailable right now"), "unavailable copy");
  assert.ok(ui.includes("Retry"), "retry affordance");
  assert.ok(ui.includes("setUsersError") && ui.includes("setGrantsError") && ui.includes("setAuditError"), "list loaders surface errors");
  // No QA/sample fixtures may ship in the production component.
  for (const canned of ["Priya", "Arjun", "Sneha", "Rahul", "1,284", "42,137", "example.com", "QA2026CD"]) {
    assert.ok(!ui.includes(canned), "no canned fixture in shipped UI: " + canned);
  }
  assert.ok(!/Math\.random/.test(ui), "no fabricated numbers");
  const redeemUi = read("components/settings/RedeemSection.tsx");
  assert.ok(redeemUi.includes('postJson("/api/redeem/claim"'), "claim posts to the real API");
  assert.ok(redeemUi.includes('postJson("/api/redeem/codes"'), "create posts to the real API");
  assert.ok(redeemUi.includes('postJson("/api/redeem/codes/disable"'), "disable posts to the real API");
  assert.ok(redeemUi.includes("body.ok === true"), "success shown only on server-confirmed ok");
});

check("analytics range: validator accepts only 7/30/90 and defaults to 30", () => {
  assert.equal(v.parseAnalyticsDays("7"), 7);
  assert.equal(v.parseAnalyticsDays("30"), 30);
  assert.equal(v.parseAnalyticsDays("90"), 90);
  assert.equal(v.parseAnalyticsDays(7), 7);
  assert.equal(v.parseAnalyticsDays(undefined), 30, "omitted range defaults to 30 days");
  assert.equal(v.parseAnalyticsDays(null), 30);
  assert.equal(v.parseAnalyticsDays(""), 30);
  assert.equal(v.parseAnalyticsDays("14"), null, "unsupported ranges are rejected, never clamped silently");
  assert.equal(v.parseAnalyticsDays("365"), null);
  assert.equal(v.parseAnalyticsDays("abc"), null);
  assert.ok(typeof v.ADMIN_MESSAGES.invalid_range === "string" && v.ADMIN_MESSAGES.invalid_range.length > 8, "invalid_range message");
  assert.deepEqual([...v.ANALYTICS_DAY_OPTIONS], [7, 30, 90]);
});

check("analytics endpoint + charts are genuine, developer-gated, and honest when empty", () => {
  const route = read("app/api/admin/analytics/route.ts");
  assert.ok(route.includes("requireControlCenterDeveloper"), "route re-verifies the Developer server-side");
  assert.ok(route.includes("parseAnalyticsDays"), "route validates the range");
  assert.ok(route.includes('adminError("invalid_range", 400)'), "bad ranges fail loudly");
  assert.ok(route.includes('"ff_admin_analytics"'), "data comes from the analytics RPC");
  const mig = read("supabase/migrations/20261231000000_admin_analytics_range.sql");
  for (const needle of ["ff_admin_analytics", "from auth.users", "from public.usage_records", "from public.credit_ledger", "referral_reward", "to service_role"]) {
    assert.ok(mig.includes(needle), needle);
  }
  const charts = read("components/admin/charts.tsx");
  for (const needle of ["ActivityChart", "DeltaChip", "ChartSkeleton", "ChartEmpty", "BarSeries", "Donut", "ToolBreakdown"]) {
    assert.ok(charts.includes(needle), "charts.tsx exports " + needle);
  }
  assert.ok(!/Math\.random/.test(charts), "no fabricated numbers in chart primitives");
  assert.ok(!charts.includes("SERVICE_ROLE"), "no privileged material in client chart code");
  const ui = read("components/admin/DeveloperControlCenter.tsx");
  assert.ok(ui.includes("/api/admin/analytics"), "Analytics tab loads from the real endpoint");
  assert.ok(ui.includes("setAnalyticsError"), "analytics failures surface an honest error state");
  assert.ok(ui.includes("ANALYTICS_DAY_OPTIONS"), "range control uses the shared validated options");
  assert.ok(ui.includes("analyticsData.tool_categories"), "tool category split rendered from RPC data");
  assert.ok(ui.includes("analyticsData.credits_consumed_series"), "credits trend rendered from ledger series");
});

console.log(`All ${passed} admin checks passed.`);
