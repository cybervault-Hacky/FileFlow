/* Developer account checks: identification, server-side resolution,
   self-promotion resistance, no fake payment records, UI wiring. */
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

check("developer is identified by the exact verified email, case-insensitive", () => {
  const src = read("lib/membership/resolve.ts");
  assert.ok(src.includes('DEVELOPER_EMAIL = "meetspace16@gmail.com"'), "exact email constant");
  assert.ok(src.includes("toLowerCase()"), "case-insensitive comparison");
  assert.ok(src.includes(".trim()"), "whitespace-tolerant");
});

check("resolver consults the service-role-only developer_accounts table", () => {
  const src = read("lib/membership/resolve.ts");
  assert.ok(src.includes('from("developer_accounts")'), "table lookup");
  assert.ok(src.includes("developerUserIds"), "batch lookup for profile shaping");
  assert.ok(!src.includes("createSupabaseServerClient"), "server-only module (admin client passed in)");
});

check("migration locks the table down: RLS on, zero policies, no client grants", () => {
  const mig = read("supabase/migrations/20261227000000_developer_accounts.sql");
  assert.ok(mig.includes("enable row level security"), "RLS enabled");
  assert.ok(mig.includes("revoke all on table public.developer_accounts from public, anon, authenticated"), "client grants revoked");
  assert.ok(mig.includes("to service_role"), "service role only");
  assert.ok(!mig.includes("create policy"), "no permissive policies");
});

check("role sync is a security-definer trigger on auth.users keyed by email", () => {
  const mig = read("supabase/migrations/20261227000000_developer_accounts.sql");
  assert.ok(mig.includes("security definer"), "definer function");
  assert.ok(mig.includes("after insert or update of email or delete on auth.users"), "trigger on auth.users");
  assert.ok(mig.includes("lower(coalesce(new.email"), "email-keyed, case-insensitive");
  assert.ok(mig.includes("on conflict (user_id) do update"), "idempotent upsert");
  assert.ok(mig.includes("from auth.users"), "backfill from auth.users");
});

check("no API route accepts developer status from the client", () => {
  const routes = [
    "app/api/usage/route.ts",
    "app/api/profile/avatar/route.ts",
    "app/api/credits/quote/route.ts",
    "app/api/credits/reserve/route.ts",
  ];
  for (const rel of routes) {
    const src = read(rel);
    assert.ok(!/body\?*\.\w*(developer|role|isAdmin|tier)/i.test(src), rel + " reads no role/tier from body");
    assert.ok(src.includes("isDeveloperUser") || src.includes("resolveIdentityTier"), rel + " resolves server-side");
  }
  // The avatar route must never take tier/email from the request.
  const avatar = read("app/api/profile/avatar/route.ts");
  assert.ok(avatar.includes("user.email"), "tier from verified session email");
  assert.ok(!avatar.includes("body?.tier") && !avatar.includes("body?.email"), "no client-supplied identity");
});

check("developer override never fabricates payment/subscription/referral rows", () => {
  for (const rel of ["lib/membership/resolve.ts", "app/api/credits/quote/route.ts", "app/api/credits/reserve/route.ts", "app/api/usage/route.ts"]) {
    const src = read(rel);
    assert.ok(!src.includes('from("plan_entitlements").insert'), rel);
    assert.ok(!src.includes('from("subscriptions")'), rel);
    assert.ok(!src.includes('from("payments")'), rel);
    assert.ok(!src.includes('from("referrals")'), rel);
  }
});

check("credits: developer is unlimited before any entitlement lookup", () => {
  for (const rel of ["app/api/credits/quote/route.ts", "app/api/credits/reserve/route.ts"]) {
    const src = read(rel);
    const devIdx = src.indexOf("isDeveloperUser(admin");
    const entIdx = src.indexOf("effectivePlan(entitlement");
    assert.ok(devIdx > -1 && entIdx > -1 && devIdx < entIdx, rel + " developer check precedes entitlement");
    assert.ok(src.includes("unlimited: true"), rel + " returns unlimited");
  }
});

check("usage API: developer tier + unlimited override, credits object suppressed", () => {
  const src = read("app/api/usage/route.ts");
  assert.ok(src.includes('isDeveloper ? "developer"'), "identityTier override");
  assert.ok(src.includes("plan === \"free\" && !isDeveloper"), "no credits payload for developer");
  assert.ok(src.includes("exhausted: false"), "never exhausted");
});

check("public profiles resolve developer tier server-side (friends/chat identity)", () => {
  const src = read("lib/social/friends.ts");
  assert.ok(src.includes("developerUserIds"), "batch developer lookup");
  assert.ok(src.includes('tierByUser.set(devId, "developer")'), "tier override applied");
});

check("developer identity renders through the existing badge/avatar components", () => {
  const tiers = read("lib/membership/tiers.ts");
  assert.ok(tiers.includes('label: "Developer"'), "developer badge label");
  assert.ok(tiers.includes('MembershipTierId = "pro" | "team" | "developer"'), "tier id widened");
  const badge = read("components/membership/MembershipBadge.tsx");
  assert.ok(badge.includes("MEMBERSHIP_TIERS[tier]"), "badge is theme-driven (developer flows through)");
  const card = read("components/dashboard/UsageCard.tsx");
  assert.ok(card.includes("Unlimited everything"), "dashboard shows developer unlimited state");
  assert.ok(card.includes('identityTier !== "developer"'), "no upgrade prompt for developer");
});

check("developer privileges do not bypass private-data authorization", () => {
  // Chat/sharing routes must still gate on friendship/blocks — the
  // developer resolver must not appear in those authorization paths.
  for (const rel of [
    "app/api/messages/route.ts",
    "app/api/messages/[userId]/route.ts",
    "app/api/shares/upload/route.ts",
    "app/api/shares/[id]/download/route.ts",
    "lib/social/chat.ts",
  ]) {
    assert.ok(!read(rel).includes("isDeveloper"), rel + " has no developer bypass");
    assert.ok(!read(rel).includes("resolveIdentityTier"), rel + " has no developer tier bypass");
  }
});

check("service-role key never reaches developer browser code", () => {
  for (const rel of [
    "components/membership/AvatarPicker.tsx",
    "components/membership/MembershipAvatar.tsx",
    "components/membership/MembershipBadge.tsx",
    "components/membership/useMembership.ts",
    "lib/membership/avatars.ts",
    "lib/membership/tiers.ts",
  ]) {
    const src = read(rel);
    assert.ok(!src.includes("getSupabaseAdminClient") && !src.includes("SERVICE_ROLE"), rel);
  }
  const resolve = read("lib/membership/resolve.ts");
  assert.ok(!resolve.includes("process.env"), "no env/secret handling in resolver");
});

console.log(`All ${passed} developer checks passed.`);
