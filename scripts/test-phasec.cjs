/* Phase C checks: Community posting policy, profile/application
   validation, reapply cooldown, deterministic trust analysis rules,
   published-workflow config validation, and migration/wiring
   assertions. No network, no database — pure logic + source checks. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = path.join(__dirname, "..", ".test-build-phasec");

let passed = 0;
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log("  PASS", name);
    });
}

const policy = require(path.join(B, "community", "policy.js"));
const trust = require(path.join(B, "community", "trust-analysis.js"));
const workflow = require(path.join(B, "workflows", "workflow.js"));

const NOW = new Date("2026-12-25T12:00:00.000Z");

const baseSignals = (patch = {}) => ({
  emailConfirmed: true,
  emailDomain: "studio.example.com",
  accountCreatedAt: "2024-01-01T00:00:00.000Z",
  hasBio: true,
  hasWebsite: true,
  hasCategory: true,
  portfolioUrl: "https://www.studio.example.com/work",
  websiteUrl: "https://studio.example.com",
  socialLinkCount: 2,
  evidenceCount: 3,
  hasOwnershipStatement: true,
  publishedPosts: 4,
  publishedWorkflows: 1,
  likesReceived: 12,
  bookmarksReceived: 3,
  followers: 40,
  followsLast24h: 2,
  reportsAgainst: 0,
  confirmedViolations: 0,
  ...patch,
});

(async () => {
  /* ---------------- URL normalization ---------------- */
  await check("normalizeHttpUrl accepts http/https and trims", () => {
    assert.deepEqual(policy.normalizeHttpUrl("  https://example.com/a ", "Link"), { ok: true, url: "https://example.com/a" });
    assert.deepEqual(policy.normalizeHttpUrl("http://example.com", "Link"), { ok: true, url: "http://example.com/" });
  });

  await check("normalizeHttpUrl rejects javascript:/data:/ftp:/bare text, blank -> ok/null", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html;base64,x", "ftp://example.com/f", "example.com", "not a url"]) {
      const r = policy.normalizeHttpUrl(bad, "Link");
      assert.equal(r.ok, false, bad);
      assert.equal(typeof r.error, "string", bad);
    }
    assert.deepEqual(policy.normalizeHttpUrl("", "Link"), { ok: true, url: null });
    assert.deepEqual(policy.normalizeHttpUrl(null, "Link"), { ok: true, url: null });
    assert.deepEqual(policy.normalizeHttpUrl(undefined, "Link"), { ok: true, url: null });
    const long = policy.normalizeHttpUrl("https://example.com/" + "x".repeat(400), "Link");
    assert.equal(long.ok, false);
    assert.match(long.error, /too long/);
  });

  /* ---------------- Post validation ---------------- */
  await check("validatePostInput accepts all 7 post types", () => {
    assert.deepEqual(policy.POST_TYPE_VALUES, ["showcase", "workflow", "resource", "tutorial", "tip", "design", "update"]);
    for (const type of policy.POST_TYPE_VALUES) {
      const r = policy.validatePostInput({ type, title: "A solid title", body: "Details." });
      assert.equal(typeof r, "object", type);
      assert.equal(r.type, type);
      assert.equal(r.visibility, "public");
    }
  });

  await check("validatePostInput enforces title/body/category limits and visibility", () => {
    assert.equal(typeof policy.validatePostInput({ type: "nope", title: "x" }), "string");
    assert.match(policy.validatePostInput({ type: "tip", title: "   " }), /title/i);
    assert.equal(typeof policy.validatePostInput({ type: "tip", title: "x".repeat(121) }), "string");
    assert.equal(typeof policy.validatePostInput({ type: "tip", title: "Ok", body: "x".repeat(4001) }), "string");
    assert.equal(typeof policy.validatePostInput({ type: "tip", title: "Ok", category: "x".repeat(61) }), "string");
    assert.match(policy.validatePostInput({ type: "tip", title: "Ok", visibility: "everyone" }), /who can see/i);
    for (const v of ["public", "followers", "private"]) {
      const r = policy.validatePostInput({ type: "update", title: "Hi", visibility: v });
      assert.equal(r.visibility, v);
    }
  });

  await check("validatePostInput rejects unsafe external links", () => {
    const r = policy.validatePostInput({ type: "resource", title: "Pack", externalUrl: "javascript:alert(1)" });
    assert.equal(typeof r, "string");
    const ok = policy.validatePostInput({ type: "resource", title: "Pack", externalUrl: "https://example.com/pack.zip" });
    assert.equal(ok.externalUrl, "https://example.com/pack.zip");
  });

  /* ---------------- Profile patch ---------------- */
  await check("validateProfilePatch bounds bio/website/category and maps columns", () => {
    assert.equal(typeof policy.validateProfilePatch({ bio: "x".repeat(281) }), "string");
    assert.equal(typeof policy.validateProfilePatch({ websiteUrl: "javascript:alert(1)" }), "string");
    assert.equal(typeof policy.validateProfilePatch({ creatorCategory: "x".repeat(61) }), "string");
    assert.equal(typeof policy.validateProfilePatch({ isProfilePublic: "yes" }), "string");
    const ok = policy.validateProfilePatch({ bio: "  Maker of tools. ", websiteUrl: "https://me.example", creatorCategory: "Design", isProfilePublic: false });
    assert.deepEqual(ok, {
      bio: "Maker of tools.",
      website_url: "https://me.example/",
      creator_category: "Design",
      is_profile_public: false,
    });
    assert.deepEqual(policy.validateProfilePatch({ bio: "" }), { bio: null });
  });

  /* ---------------- Verification application validation ---------------- */
  await check("validateVerificationApplication normalizes a complete application", () => {
    const r = policy.validateVerificationApplication({
      displayName: "  Ada Maker ",
      category: "Design",
      reason: "I publish original templates.",
      portfolioUrl: "https://ada.example/work",
      websiteUrl: "",
      socialLinks: ["https://profiles.example/ada", "", "  https://social.example/@ada "],
      ownershipStatement: "Everything here is my own work.",
      extraInfo: "",
    });
    assert.equal(typeof r, "object");
    assert.equal(r.displayName, "Ada Maker");
    assert.equal(r.portfolioUrl, "https://ada.example/work");
    assert.equal(r.websiteUrl, null);
    assert.deepEqual(r.socialLinks, ["https://profiles.example/ada", "https://social.example/@ada"]);
    assert.equal(r.extraInfo, null);
  });

  await check("validateVerificationApplication rejects missing reason, >5 links, bad schemes, long texts", () => {
    assert.equal(typeof policy.validateVerificationApplication({ displayName: "Ada", reason: "" }), "string");
    assert.equal(typeof policy.validateVerificationApplication({ displayName: "", reason: "Because." }), "string");
    assert.equal(typeof policy.validateVerificationApplication({ displayName: "x".repeat(81), reason: "Because." }), "string");
    assert.equal(
      typeof policy.validateVerificationApplication({
        displayName: "Ada", reason: "Because.",
        socialLinks: ["https://a.example", "https://b.example", "https://c.example", "https://d.example", "https://e.example", "https://f.example"],
      }),
      "string"
    );
    assert.equal(
      typeof policy.validateVerificationApplication({ displayName: "Ada", reason: "Because.", socialLinks: "https://a.example" }),
      "string"
    );
    assert.equal(typeof policy.validateVerificationApplication({ displayName: "Ada", reason: "Because.", portfolioUrl: "data:text/plain,hi" }), "string");
    assert.equal(typeof policy.validateVerificationApplication({ displayName: "Ada", reason: "x".repeat(1001) }), "string");
    assert.equal(typeof policy.validateVerificationApplication({ displayName: "Ada", reason: "Because.", ownershipStatement: "x".repeat(1501) }), "string");
    assert.equal(typeof policy.validateVerificationApplication({ displayName: "Ada", reason: "Because.", extraInfo: "x".repeat(1501) }), "string");
  });

  /* ---------------- Cooldown + live statuses ---------------- */
  await check("reapply cooldown: 30 days after rejection, immediate otherwise", () => {
    assert.equal(policy.VERIFICATION_REAPPLY_COOLDOWN_DAYS, 30);
    const after = policy.reapplyAfterFor(NOW);
    assert.equal(new Date(after).getTime() - NOW.getTime(), 30 * 24 * 3600_000);
    assert.equal(policy.reapplyEligible(null, NOW), true);
    assert.equal(policy.reapplyEligible({ status: "pending", reapply_after: after }, NOW), true);
    assert.equal(policy.reapplyEligible({ status: "approved", reapply_after: after }, NOW), true);
    assert.equal(policy.reapplyEligible({ status: "rejected", reapply_after: "2026-12-24T00:00:00.000Z" }, NOW), true);
    assert.equal(policy.reapplyEligible({ status: "rejected", reapply_after: "2026-12-26T00:00:00.000Z" }, NOW), false);
    assert.equal(policy.reapplyEligible({ status: "revoked", reapply_after: "2027-06-01T00:00:00.000Z" }, NOW), false);
    assert.equal(policy.reapplyEligible({ status: "rejected", reapply_after: null }, NOW), true);
  });

  await check("live statuses are exactly pending/under_review/more_info_requested", () => {
    for (const s of ["pending", "under_review", "more_info_requested"]) assert.equal(policy.isLiveVerificationStatus(s), true, s);
    for (const s of ["approved", "rejected", "revoked", "withdrawn", ""]) assert.equal(policy.isLiveVerificationStatus(s), false, s);
  });

  /* ---------------- Trust analysis ---------------- */
  await check("trust: strong applicant -> recommend_approval, no concerns, no score", () => {
    const a = trust.analyzeCreatorTrust(baseSignals(), NOW);
    assert.equal(a.recommendation, "recommend_approval");
    assert.deepEqual(a.concerns, []);
    assert.deepEqual(a.missingEvidence, []);
    assert.equal("score" in a, false);
    assert.equal("trustScore" in a, false);
    assert.ok(a.signals.some((s) => s.key === "portfolio" && s.status === "positive" && /matches/.test(s.detail)));
    assert.match(a.explanation, /Follower count, account age, post count, and membership tier were not used/);
    assert.equal(a.historySummary.emailConfirmed, true);
  });

  await check("trust: new account, zero followers/posts is NEVER an automatic rejection", () => {
    const a = trust.analyzeCreatorTrust(
      baseSignals({
        accountCreatedAt: "2026-12-24T00:00:00.000Z",
        followers: 0,
        publishedPosts: 0,
        publishedWorkflows: 0,
        likesReceived: 0,
        bookmarksReceived: 0,
      }),
      NOW
    );
    assert.notEqual(a.recommendation, "recommend_rejection");
    assert.equal(a.recommendation, "manual_review"); // no published work yet -> human look, not rejection
    assert.ok(a.signals.some((s) => s.key === "account_age" && s.status === "neutral"));
    assert.ok(a.signals.some((s) => s.key === "followers" && s.status === "neutral"));
    assert.deepEqual(a.concerns, []);
  });

  await check("trust: missing identity evidence -> request_more_info (not rejection)", () => {
    const a = trust.analyzeCreatorTrust(
      baseSignals({
        emailConfirmed: false,
        hasBio: false,
        hasWebsite: false,
        hasCategory: false,
        portfolioUrl: null,
        websiteUrl: null,
        socialLinkCount: 0,
        evidenceCount: 0,
        hasOwnershipStatement: false,
      }),
      NOW
    );
    assert.equal(a.recommendation, "request_more_info");
    assert.ok(a.missingEvidence.length >= 3);
    assert.ok(a.missingEvidence.some((m) => /portfolio or official website/i.test(m)));
    assert.ok(a.missingEvidence.some((m) => /ownership/i.test(m)));
    assert.ok(a.signals.some((s) => s.key === "portfolio" && s.status === "concern"));
  });

  await check("trust: >=3 confirmed violations -> recommend_rejection; 1-2 -> manual_review", () => {
    const three = trust.analyzeCreatorTrust(baseSignals({ confirmedViolations: 3 }), NOW);
    assert.equal(three.recommendation, "recommend_rejection");
    assert.ok(three.signals.some((s) => s.key === "violations" && s.status === "concern"));
    const one = trust.analyzeCreatorTrust(baseSignals({ confirmedViolations: 1 }), NOW);
    assert.equal(one.recommendation, "manual_review");
    assert.notEqual(one.recommendation, "recommend_rejection");
    assert.ok(one.concerns.some((c) => /confirmed moderation violation/i.test(c)));
  });

  await check("trust: unverified reports stay neutral and never block approval", () => {
    const a = trust.analyzeCreatorTrust(baseSignals({ reportsAgainst: 25 }), NOW);
    assert.equal(a.recommendation, "recommend_approval");
    const rep = a.signals.find((s) => s.key === "reports");
    assert.ok(rep && rep.status === "neutral");
    assert.match(rep.detail, /not treated as proven misconduct/);
    assert.equal(a.historySummary.reportsAgainstUnverified, 25);
    assert.deepEqual(a.concerns, []);
  });

  await check("trust: rapid follows (>=50/24h) is a spam concern -> manual_review", () => {
    const a = trust.analyzeCreatorTrust(baseSignals({ followsLast24h: 120 }), NOW);
    assert.ok(a.signals.some((s) => s.key === "follow_velocity" && s.status === "concern"));
    assert.ok(a.concerns.some((c) => /rapid follow/i.test(c)));
    assert.equal(a.recommendation, "manual_review");
    const under = trust.analyzeCreatorTrust(baseSignals({ followsLast24h: 49 }), NOW);
    assert.equal(under.signals.some((s) => s.key === "follow_velocity"), false);
    assert.equal(under.recommendation, "recommend_approval");
  });

  await check("trust: domain mismatch flagged; free-mail domains never mismatch", () => {
    const mismatch = trust.analyzeCreatorTrust(
      baseSignals({ emailDomain: "other.example.org", portfolioUrl: "https://studio.example.com/work" }),
      NOW
    );
    assert.ok(mismatch.signals.some((s) => s.key === "portfolio" && /Domain mismatch/.test(s.label)));
    assert.ok(mismatch.concerns.some((c) => /does not match the account email domain/i.test(c)));
    assert.equal(mismatch.recommendation, "manual_review");

    const gmail = trust.analyzeCreatorTrust(
      baseSignals({ emailDomain: "gmail.com", portfolioUrl: "https://ada-portfolio.example/work", websiteUrl: null }),
      NOW
    );
    assert.ok(gmail.signals.some((s) => s.key === "portfolio" && s.label === "Portfolio provided"));
    assert.deepEqual(gmail.concerns, []);
    assert.equal(gmail.recommendation, "recommend_approval");
  });

  await check("trust: deterministic, no numeric score, domainOf strips www", () => {
    const a1 = trust.analyzeCreatorTrust(baseSignals({ reportsAgainst: 2, followsLast24h: 60 }), NOW);
    const a2 = trust.analyzeCreatorTrust(baseSignals({ reportsAgainst: 2, followsLast24h: 60 }), NOW);
    assert.deepEqual(a1, a2);
    for (const v of Object.values(a1.historySummary)) {
      assert.ok(v === null || ["number", "string", "boolean"].includes(typeof v));
    }
    assert.equal(trust.domainOf("https://www.Example.COM/x"), "example.com");
    assert.equal(trust.domainOf(null), null);
    assert.equal(trust.domainOf("not a url"), null);
  });

  /* ---------------- Published workflow config validation ---------------- */
  const goodSteps = [
    { id: "s1", type: "rotate-flip", rotateSteps: 1, flipH: false, flipV: true },
    { id: "s2", type: "resize", width: 1200, height: null },
  ];

  await check("published workflow config: valid steps sanitize + pass at any tier", () => {
    const v = workflow.validateSavedWorkflow({ name: "Studio preset", steps: goodSteps }, "free");
    assert.equal(typeof v, "object");
    assert.equal(v.name, "Studio preset");
    assert.equal(v.steps.length, 2);
    assert.equal(v.steps[0].type, "rotate-flip");
  });

  await check("published workflow config: unknown/malformed steps rejected (no arbitrary code)", () => {
    const evil = workflow.validateSavedWorkflow(
      { name: "Evil", steps: [{ id: "x", type: "run-javascript", code: "steal()" }] },
      "developer"
    );
    assert.equal(typeof evil, "string");
    const noId = workflow.validateSavedWorkflow(
      { name: "Evil", steps: [{ type: "resize", width: 10, height: null }] },
      "developer"
    );
    assert.equal(typeof noId, "string");
    const badCrop = workflow.validateSavedWorkflow(
      { name: "Bad crop", steps: [{ id: "c", type: "crop", xPct: 80, yPct: 0, wPct: 50, hPct: 50 }] },
      "developer"
    );
    assert.equal(typeof badCrop, "string");
  });

  await check("published workflow config: step-count enforced per tier", () => {
    const four = [
      ...goodSteps,
      { id: "s3", type: "rotate-flip", rotateSteps: 0, flipH: true, flipV: false },
      { id: "s4", type: "resize", width: null, height: 800 },
    ];
    const free = workflow.validateSavedWorkflow({ name: "Chain", steps: four }, "free");
    assert.equal(typeof free, "string");
    assert.match(free, /steps/i);
    const dev = workflow.validateSavedWorkflow({ name: "Chain", steps: four }, "developer");
    assert.equal(typeof dev, "object");
  });

  /* ---------------- Migration assertions ---------------- */
  const migration = read("supabase/migrations/20261233000000_community_verified_creators.sql");

  await check("migration creates community + verification tables with RLS enabled", () => {
    for (const t of [
      "creator_follows", "community_posts", "community_post_assets", "community_likes",
      "community_bookmarks", "community_collections", "community_collection_items",
      "creator_verification_requests", "creator_verification_evidence",
      "creator_verification_assessments", "creator_verification_badges", "creator_verification_audit",
    ]) {
      assert.ok(migration.includes(`create table if not exists public.${t}`), t);
      assert.ok(migration.includes(`alter table public.${t} enable row level security`), `${t} RLS`);
    }
  });

  await check("migration: verification tables are deny-all to clients (no client policies)", () => {
    const statements = migration.split(";");
    const bad = statements.filter(
      (s) => /create policy/i.test(s) && /creator_verification_(requests|evidence|assessments|badges|audit)/.test(s)
    );
    assert.deepEqual(bad, []);
    assert.ok(/revoke all on public\.creator_verification_audit/i.test(migration));
  });

  await check("migration: new private bucket for community assets; shared-files stays private", () => {
    assert.ok(migration.includes("community-assets"));
    assert.ok(!/community-assets[^;]*public\s*=\s*true/i.test(migration));
    assert.ok(!/shared-files[^;]*public\s*=\s*true/i.test(migration));
    assert.ok(migration.includes("creator_verification_one_live_idx"), "one live application per creator");
  });

  /* ---------------- Wiring assertions ---------------- */
  await check("sidebar exposes Community and preserves existing entries", () => {
    const sb = read("components/dashboard/Sidebar.tsx");
    assert.ok(sb.includes('label: "Community"') && sb.includes('href: "/app/community"'));
    for (const label of ["Overview", "All Tools", "Image Tools", "PDF Tools", "Recent Files", "Friends", "Chat", "Settings"]) {
      assert.ok(sb.includes(`label: "${label}"`), label);
    }
    assert.ok(sb.includes('label === "Community"') && sb.includes('pathname.startsWith("/app/community")'));
  });

  await check("developer verification APIs re-verify Developer server-side", () => {
    for (const rel of [
      "app/api/developer/verification/route.ts",
      "app/api/developer/verification/[id]/route.ts",
      "app/api/developer/verification/[id]/decision/route.ts",
    ]) {
      const src = read(rel);
      assert.ok(src.includes("isDeveloperUser"), rel);
    }
    const decision = read("app/api/developer/verification/[id]/decision/route.ts");
    assert.ok(decision.includes("creator_verification_badges"), "badge created server-side on approval");
    assert.ok(decision.includes("recordVerificationAudit"), "audit written on decision");
    assert.ok(read("lib/community/server.ts").includes("creator_verification_audit"), "audit helper writes append-only audit table");
  });

  await check("no service-role usage in community browser code", () => {
    const files = [
      "lib/community/client.ts", "lib/community/policy.ts",
      "components/community/Composer.tsx", "components/community/FeedView.tsx",
      "components/community/PostCard.tsx", "components/community/PostDetailView.tsx",
      "components/community/ProfileView.tsx", "components/community/SavedView.tsx",
      "components/community/SettingsView.tsx", "components/community/VerificationView.tsx",
      "components/developer/VerificationCenter.tsx",
    ];
    for (const rel of files) {
      const src = read(rel);
      assert.ok(!/service_role|SERVICE_ROLE|serviceRole/i.test(src), rel);
    }
  });

  await check("badge component carries the exact verified tooltip copy", () => {
    const badge = read("components/community/VerifiedBadge.tsx");
    assert.ok(badge.includes("Identity and creator trust reviewed by FileFlow"));
  });

  console.log(`\nPhase C: ${passed} checks passed.`);
})().catch((e) => {
  console.error("\nFAILED:", e && e.message ? e.message : e);
  process.exit(1);
});
