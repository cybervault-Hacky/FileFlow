/* Animated membership identity verification. Run: npm run test:membership
 * Compiles lib/membership/tiers.ts (pure config + resolver) and checks:
 * every EXISTING paid tier (Pro $8, Team $24/seat from the pricing page)
 * has a distinct theme; monthly/yearly share one identity; cancelled
 * retains identity until period end; expired/refunded lose it; Free
 * never gets effects. Also checks the CSS animation layer + reduced
 * motion guard exist, and that no avatar site bypasses the components. */
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const build = path.join(__dirname, "..", ".test-build-membership");
const tiers = require(path.join(build, "membership/tiers.js"));

let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log("  ok -", name); };
const read = (rel) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
const NOW = new Date("2026-12-25T10:00:00.000Z");
const FUTURE = "2027-01-24T10:00:00.000Z";
const PAST = "2026-01-24T10:00:00.000Z";

(async () => {
  await t("every existing paid tier has a theme; labels match pricing page", async () => {
    assert.equal(tiers.MEMBERSHIP_TIERS.pro.label, "Pro");
    assert.equal(tiers.MEMBERSHIP_TIERS.team.label, "Team");
    for (const th of Object.values(tiers.MEMBERSHIP_TIERS)) {
      assert.ok(th.colors.c1 && th.colors.c2 && th.colors.c3, th.id);
      assert.ok(th.badgeBackground.includes("linear-gradient"), th.id);
      assert.ok(th.ringDurationS > 0 && th.auraDurationS > 0 && th.badgeFlowDurationS > 0, th.id);
    }
  });
  await t("tier identities are visually distinct (no label-only differences)", async () => {
    const p = tiers.MEMBERSHIP_TIERS.pro;
    const tm = tiers.MEMBERSHIP_TIERS.team;
    assert.notEqual(p.colors.c1, tm.colors.c1);
    assert.notEqual(p.colors.c2, tm.colors.c2);
    assert.notEqual(p.colors.c3, tm.colors.c3);
    assert.notEqual(p.aura, tm.aura);
    assert.notEqual(p.badgeBackground, tm.badgeBackground);
    assert.notEqual(p.badgeForeground, tm.badgeForeground);
    assert.notEqual(p.ringDurationS, tm.ringDurationS);
  });
  await t("monthly and yearly Pro share the SAME identity", async () => {
    assert.equal(tiers.tierForPlan("pro_monthly"), "pro");
    assert.equal(tiers.tierForPlan("pro_yearly"), "pro");
    assert.equal(tiers.tierForPlan("pro_monthly"), tiers.tierForPlan("pro_yearly"));
    const m = tiers.identityTierForEntitlement({ plan: "pro_monthly", status: "active", current_period_end: FUTURE }, NOW);
    const y = tiers.identityTierForEntitlement({ plan: "pro_yearly", status: "active", current_period_end: FUTURE }, NOW);
    assert.equal(m, "pro");
    assert.equal(y, "pro");
  });
  await t("cancelled retains identity until period end, then loses it", async () => {
    assert.equal(tiers.identityTierForEntitlement({ plan: "pro_monthly", status: "cancelled", current_period_end: FUTURE }, NOW), "pro");
    assert.equal(tiers.identityTierForEntitlement({ plan: "pro_monthly", status: "cancelled", current_period_end: PAST }, NOW), "free");
  });
  await t("expired/completed/refunded/free/unknown never get paid identity", async () => {
    for (const status of ["expired", "completed", "refunded", "pending"]) {
      assert.equal(tiers.identityTierForEntitlement({ plan: "pro_monthly", status, current_period_end: FUTURE }, NOW), "free", status);
    }
    assert.equal(tiers.identityTierForEntitlement({ plan: "free", status: "active", current_period_end: FUTURE }, NOW), "free");
    assert.equal(tiers.identityTierForEntitlement(null, NOW), "free");
    assert.equal(tiers.identityTierForEntitlement(undefined, NOW), "free");
    assert.equal(tiers.identityTierForEntitlement({ plan: "pro_monthly", status: "active", current_period_end: null }, NOW), "free");
    assert.equal(tiers.identityTierForEntitlement({ plan: "pro_monthly", status: "active", current_period_end: "not-a-date" }, NOW), "free");
  });
  await t("future Team entitlements resolve to the team identity (interface ready)", async () => {
    assert.equal(tiers.tierForPlan("team"), "team");
    assert.equal(tiers.identityTierForEntitlement({ plan: "team", status: "active", current_period_end: FUTURE }, NOW), "team");
    assert.equal(tiers.identityTierForEntitlement({ plan: "team", status: "active", current_period_end: PAST }, NOW), "free");
  });
  await t("CSS layer: continuous ring/aura/badge animations + reduced-motion guard", async () => {
    const css = read("app/globals.css");
    for (const needle of [".mem-avatar-ring::before", "@keyframes mem-spin", "@keyframes mem-breathe", "@keyframes mem-flow", "@keyframes mem-sweep", "@keyframes mem-twinkle", ".mem-badge::after", "prefers-reduced-motion"]) {
      assert.ok(css.includes(needle), needle);
    }
    const rmBlock = css.indexOf("@media (prefers-reduced-motion: reduce)", css.indexOf(".mem-badge-md"));
    assert.ok(rmBlock > 0 && css.indexOf("animation: none", rmBlock) > rmBlock, "membership reduced-motion disable");
  });
  await t("all avatar sites use MembershipAvatar; identity comes from server hook", async () => {
    for (const rel of ["components/dashboard/Sidebar.tsx", "components/dashboard/DashboardHome.tsx", "app/app/settings/page.tsx"]) {
      const src = read(rel);
      assert.ok(src.includes("MembershipAvatar"), rel);
      assert.ok(src.includes("useMembership()"), rel);
    }
    const hook = read("components/membership/useMembership.ts");
    assert.ok(hook.includes("fetchUsageStatus"), "hook reads server usage/entitlement");
    assert.ok(!/localStorage\.(getItem|setItem)/.test(hook), "no client-side membership flag in localStorage");
    const usageRoute = read("app/api/usage/route.ts");
    assert.ok(usageRoute.includes("identityTierForEntitlement"), "server computes identity tier");
  });
  await t("pricing page plans unchanged (Starter/Pro/Team, $0/$8/$24)", async () => {
    const src = read("components/landing/Sections.tsx");
    for (const needle of ['name: "Starter"', 'price: "$0"', 'name: "Pro"', 'price: "$8"', 'name: "Team"', 'price: "$24"']) {
      assert.ok(src.includes(needle), needle);
    }
  });

  await t("avatar catalog: free basics + premium tiers + future developer slot", async () => {
    const av = require(path.join(build, "membership/avatars.js"));
    const ids = av.AVATAR_CATALOG.map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length, "ids unique");
    assert.equal(av.DEFAULT_AVATAR_ID, "free-default");
    for (const a of av.AVATAR_CATALOG) {
      assert.ok(a.gradient.includes("linear-gradient"), a.id);
      assert.ok(a.label && a.pattern, a.id);
    }
    const free = av.AVATAR_CATALOG.filter((a) => a.requiredTier === "free");
    assert.ok(free.length >= 5 && free.every((a) => a.pattern === "plain"), "polished free basics, no premium pattern");
    const pro = av.AVATAR_CATALOG.filter((a) => a.requiredTier === "pro");
    const team = av.AVATAR_CATALOG.filter((a) => a.requiredTier === "team");
    assert.ok(pro.length >= 3 && team.length >= 3, "premium collections exist");
    assert.ok(team.every((a) => a.pattern !== "plain" && !pro.some((p) => p.pattern === a.pattern && p.gradient === a.gradient)), "team visibly distinct");
    const dev = av.AVATAR_CATALOG.filter((a) => a.requiredTier === "developer");
    assert.ok(dev.length >= 1, "developer slot reserved for architecture");
    assert.ok(av.pickableAvatars().some((a) => a.requiredTier === "developer"), "developer avatars listed (locked for non-developers)");
  });

  await t("avatar entitlement matrix + graceful fallback", async () => {
    const av = require(path.join(build, "membership/avatars.js"));
    const byId = (id) => av.AVATAR_CATALOG.find((a) => a.id === id);
    assert.equal(av.canUseAvatar(byId("free-sky"), "free"), true);
    assert.equal(av.canUseAvatar(byId("pro-aurora"), "free"), false);
    assert.equal(av.canUseAvatar(byId("pro-aurora"), "pro"), true);
    assert.equal(av.canUseAvatar(byId("team-crest"), "pro"), false);
    assert.equal(av.canUseAvatar(byId("team-crest"), "team"), true);
    assert.equal(av.canUseAvatar(byId("pro-aurora"), "team"), true, "higher tier includes lower premium");
    assert.equal(av.canUseAvatar(byId("dev-signal"), "team"), false, "developer avatars locked below developer tier");
    assert.equal(av.canUseAvatar(byId("dev-signal"), "developer"), true, "developer account unlocks developer avatars");
    assert.equal(av.canUseAvatar(byId("team-crest"), "developer"), true, "developer includes every lower premium avatar");
    assert.equal(av.canUseAvatar(byId("pro-aurora"), "developer"), true);
    // downgrade/expiry/unknown all degrade to the free default
    assert.equal(av.resolveAvatar("team-crest", "free").id, "free-default");
    assert.equal(av.resolveAvatar("pro-aurora", "free").id, "free-default");
    assert.equal(av.resolveAvatar("does-not-exist", "team").id, "free-default");
    assert.equal(av.resolveAvatar(null, "pro").id, "free-default");
    assert.equal(av.resolveAvatar("dev-signal", "team").id, "free-default", "locked developer avatar falls back gracefully");
    assert.equal(av.resolveAvatar("dev-signal", "developer").id, "dev-signal");
    assert.equal(av.effectiveAvatarId("team-halo", "team"), "team-halo");
  });

  await t("avatar patterns are CSS-only with reduced-motion coverage", async () => {
    const css = read("app/globals.css");
    for (const cls of [".avp-aurora", ".avp-orbit", ".avp-prism", ".avp-crest", ".avp-halo", ".avp-onyx", ".av-core"]) {
      assert.ok(css.includes(cls), cls);
    }
    const rm = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)", css.indexOf(".avp-aurora")));
    assert.ok(rm.includes(".avp-aurora") && rm.includes(".avp-orbit"), "animated patterns respect reduced motion");
    const api = read("app/api/profile/avatar/route.ts");
    assert.ok(api.includes("resolveIdentityTier") && api.includes("canUseAvatar"), "server re-validates tier before saving");
  });

  await t("developer theme is visually distinct from Pro and Team", async () => {
    const dev = tiers.MEMBERSHIP_TIERS.developer;
    assert.ok(dev, "developer theme exists");
    assert.equal(dev.label, "Developer");
    const p = tiers.MEMBERSHIP_TIERS.pro;
    const tm = tiers.MEMBERSHIP_TIERS.team;
    for (const other of [p, tm]) {
      assert.notEqual(dev.colors.c1, other.colors.c1);
      assert.notEqual(dev.colors.c2, other.colors.c2);
      assert.notEqual(dev.badgeBackground, other.badgeBackground);
      assert.notEqual(dev.badgeForeground, other.badgeForeground);
      assert.notEqual(dev.aura, other.aura);
    }
    assert.ok(tiers.isPaidIdentity("developer"), "developer counts as paid access");
    assert.equal(tiers.isPaidIdentity("free"), false);
    assert.equal(tiers.tierForPlan("pro_monthly"), "pro");
    assert.equal(tiers.tierForPlan("developer"), null, "developer is never derived from a payment plan");
  });

  console.log(`\nAll ${passed} membership-identity checks passed.`);
})().catch((e) => { console.error("FAILED:", e); process.exit(1); });
