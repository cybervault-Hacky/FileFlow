/* Redeem-code checks: pure validation logic (compiled to
   .test-build-redeem/ — see test:redeem npm script) + wiring/source
   assertions proving server-side Developer gating, verified-email
   enforcement, atomic RPC usage, and that no privileged material can
   reach client code. Live database behaviour is verified separately
   against the project (see PR notes). */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const v = require(path.join(root, ".test-build-redeem", "validate.js"));
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("  PASS", name);
}

check("reward constants: invitee 20, inviter 40", () => {
  assert.equal(v.REFERRAL_INVITEE_CREDITS, 20);
  assert.equal(v.REFERRAL_INVITER_CREDITS, 40);
});

check("normalizeCode trims, uppercases and strips whitespace", () => {
  assert.equal(v.normalizeCode("  ab12 cd\n"), "AB12CD");
  assert.equal(v.normalizeCode("test42"), "TEST42");
  assert.equal(v.normalizeCode(""), "");
  assert.equal(v.normalizeCode(null), "");
  assert.equal(v.normalizeCode(42), "");
});

check("code format: 6-32 chars, alnum start, alnum/-/_ body (uppercase)", () => {
  assert.equal(v.isValidCodeFormat("ABC123"), true);
  assert.equal(v.isValidCodeFormat("ABC-DEF_2"), true);
  assert.equal(v.isValidCodeFormat("AB1"), false);
  assert.equal(v.isValidCodeFormat("-ABCDE"), false);
  assert.equal(v.isValidCodeFormat("_ABCDE"), false);
  assert.equal(v.isValidCodeFormat("AB CDE"), false);
  assert.equal(v.isValidCodeFormat("abc123"), false); // must be normalized first
  assert.equal(v.isValidCodeFormat("A".repeat(32)), true);
  assert.equal(v.isValidCodeFormat("A".repeat(33)), false);
});

check("generateCode: 10 chars from the unambiguous alphabet, unique in practice", () => {
  const alphabet = new Set("ABCDEFGHJKLMNPQRSTUVWXYZ23456789".split(""));
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const code = v.generateCode();
    assert.equal(code.length, 10);
    for (const ch of code) assert.ok(alphabet.has(ch), `unexpected char ${ch}`);
    assert.ok(v.isValidCodeFormat(code));
    seen.add(code);
  }
  assert.equal(seen.size, 200);
});

check("credits input bounds: integer 1..100000", () => {
  assert.equal(v.parseCreditsInput(40), 40);
  assert.equal(v.parseCreditsInput("40"), 40);
  assert.equal(v.parseCreditsInput(1), 1);
  assert.equal(v.parseCreditsInput(100000), 100000);
  for (const bad of [0, -5, 3.5, 100001, "abc", "", null, undefined, NaN]) {
    assert.equal(v.parseCreditsInput(bad), null, `expected null for ${String(bad)}`);
  }
});

check("max-uses bounds: integer 1..1000000", () => {
  assert.equal(v.parseMaxUsesInput(1), 1);
  assert.equal(v.parseMaxUsesInput(1000000), 1000000);
  for (const bad of [0, -1, 2.5, 1000001, "x", null]) {
    assert.equal(v.parseMaxUsesInput(bad), null, `expected null for ${String(bad)}`);
  }
});

check("every error code has a user-facing message", () => {
  for (const code of [
    "invalid_code", "code_disabled", "code_expired", "code_exhausted",
    "already_redeemed", "referral_already_applied", "self_referral",
    "cannot_redeem_own_code", "email_not_verified", "developer_required",
  ]) {
    assert.ok(typeof v.REDEEM_MESSAGES[code] === "string" && v.REDEEM_MESSAGES[code].length > 8, code);
  }
});

const claimRoute = read("app/api/redeem/claim/route.ts");
const codesRoute = read("app/api/redeem/codes/route.ts");
const disableRoute = read("app/api/redeem/codes/disable/route.ts");
const redeemServer = read("lib/redeem/server.ts");
const section = read("components/settings/RedeemSection.tsx");
const settingsPage = read("app/app/settings/page.tsx");
const migration = read("supabase/migrations/20261228000000_redeem_codes.sql");

check("claim route redeems only via atomic RPCs as the session user", () => {
  assert.ok(claimRoute.includes('rpc("ff_redeem_code"'));
  assert.ok(claimRoute.includes('rpc("ff_redeem_referral_code"'));
  assert.ok(claimRoute.includes("p_user: user.id"));
  assert.ok(!claimRoute.includes("body.user"), "claim route must never take the user id from the body");
});

check("claim route requires verified email server-side (anti-farming)", () => {
  assert.ok(claimRoute.includes("email_confirmed_at"));
  assert.ok(claimRoute.includes("getUserById"));
  assert.ok(claimRoute.includes('"email_not_verified"') || claimRoute.includes("email_not_verified"));
});

check("claim route is rate limited per user", () => {
  assert.ok(claimRoute.includes("overLimit"));
  assert.ok(claimRoute.includes("rate_limited"));
});

check("code management routes are gated by server-resolved Developer tier", () => {
  assert.ok(redeemServer.includes("resolveIdentityTier"));
  assert.ok(redeemServer.includes('"developer"'));
  assert.ok(codesRoute.includes("requireDeveloper()"));
  assert.ok(disableRoute.includes("requireDeveloper()"));
});

check("disable route only touches codes the caller created", () => {
  assert.ok(disableRoute.includes('.eq("created_by", ctx.userId)'));
});

check("creation validates against existing referral codes (no namespace collision)", () => {
  assert.ok(codesRoute.includes("referral_code"));
  assert.ok(codesRoute.includes("code_conflicts_with_referral"));
  assert.ok(codesRoute.includes("generateCode()"));
});

check("Settings UI contains the spec copy and no privileged material", () => {
  assert.ok(section.includes("Have a code? Redeem it to unlock credits or rewards."));
  assert.ok(section.includes("Claim Code"));
  assert.ok(section.includes("Create Redeem Code"));
  assert.ok(!section.includes("service_role"));
  assert.ok(!section.includes("getSupabaseAdminClient"));
  assert.ok(!section.includes("lib/redeem/server"));
  assert.ok(settingsPage.includes("RedeemSection"));
});

check("Developer panel is keyed to the server-resolved tier, not email text", () => {
  assert.ok(section.includes('membership.tier === "developer"'));
  assert.ok(!section.includes("meetspace16@gmail.com"));
});

check("migration: tables are RLS-on, service-role only, with uniqueness guards", () => {
  assert.ok(migration.includes("enable row level security"));
  assert.ok(migration.includes("revoke all on public.redeem_codes from anon, authenticated"));
  assert.ok(migration.includes("unique (user_id, code_id)"));
  assert.ok(migration.includes("on conflict (invited_id) do nothing"));
  assert.ok(migration.includes("grant execute on function public.ff_redeem_code"));
  assert.ok(migration.includes("grant execute on function public.ff_redeem_referral_code"));
});

check("migration: ledger accepts redeem_code reason; referral pays invitee 20 + inviter 40", () => {
  assert.ok(migration.includes("'redeem_code'"));
  assert.ok(migration.includes("'referral_invitee:'"));
  assert.ok(migration.includes("'referral:'"));
});

check("credit store + UsageCard understand the redeem_code ledger reason", () => {
  assert.ok(read("lib/credits/store.ts").includes('"redeem_code"'));
  assert.ok(read("components/dashboard/UsageCard.tsx").includes('tx.reason === "redeem_code"'));
});

console.log(`\nAll ${passed} redeem checks passed.`);
