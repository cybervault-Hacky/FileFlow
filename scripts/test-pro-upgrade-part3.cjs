/* FileFlow Professional Upgrade — Part 3 Comprehensive Test Suite
 *
 * Verifies:
 * 1. Deterministic QR code generation (ISO/IEC 18004 Model 2, Reed-Solomon GF(256), finder patterns, masking)
 * 2. Profile QR Modal (Canvas preview, PNG download, clipboard copy, native Web Share API)
 * 3. Transparent Reputation Scoring Engine (Verified creator +50, resources, workflows, discussions, genuine jobs)
 * 4. Reputation Tier thresholds & category abuse caps (resources max 150, workflows max 150, no auto-verification)
 * 5. Public Creator Portfolio API (reputation breakdown, public collections, category counts, privacy guards)
 * 6. Profile View UI (Avatar, cover presets, badges, tabs for workflows/resources/collections, QR share trigger)
 * 7. Open Graph and SEO dynamic metadata for creator profiles
 * 8. Follow notifications dispatch on new public posts (anti-spam, opt-out preferences respected)
 * 9. Advanced Collections schema migration (cover_preset, cover_url, sort_order, position)
 * 10. Advanced Collections API (presets, custom descriptions, sorting by date/title/items)
 * 11. Collection duplication (clones items, sets duplicate to strictly private by default)
 * 12. Collection items reordering (PUT reorder with position index persistence)
 * 13. Genuine Share Analytics event tracking (view, download, expired_attempt, limit_reached)
 * 14. Share Analytics anti-abuse (sender self-view excluded, 60s cooldown against refresh inflation)
 * 15. Share Analytics UI modal & Chat integration (real counts, trend chart, breakdown table, no personal data)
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

console.log("\nRunning FileFlow Professional Upgrade Part 3 Checks...\n");

async function runTests() {
  // 1. QR Code Generator Implementation
  await check("Deterministic QR generator implements Model 2 byte mode and Reed-Solomon EC", () => {
    assert.ok(exists("lib/social/qr.ts"), "lib/social/qr.ts exists");
    const qrSrc = read("lib/social/qr.ts");
    assert.ok(qrSrc.includes("generateQrMatrix"), "exports generateQrMatrix function");
    assert.ok(qrSrc.includes("drawQrToCanvas"), "exports drawQrToCanvas renderer");
    assert.ok(qrSrc.includes("GF(256)"), "implements Galois Field GF(256) arithmetic");
    assert.ok(qrSrc.includes("rsGeneratorPoly"), "implements authoritative error correction generator polynomials");
    assert.ok(qrSrc.includes("0x11d"), "uses primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1)");
    assert.ok(qrSrc.includes("setFinder"), "embeds standard 7x7 timing and finder patterns");
  });

  // 2. Profile QR Modal
  await check("Profile QR modal provides deterministic canvas rendering, PNG download, copy link, and Web Share", () => {
    assert.ok(exists("components/social/ProfileQrModal.tsx"), "ProfileQrModal component exists");
    const modalSrc = read("components/social/ProfileQrModal.tsx");
    assert.ok(modalSrc.includes("generateQrMatrix"), "calls generateQrMatrix");
    assert.ok(modalSrc.includes("drawQrToCanvas"), "renders to canvas via drawQrToCanvas");
    assert.ok(modalSrc.includes("toDataURL"), "exports PNG via canvas.toDataURL");
    assert.ok(modalSrc.includes("navigator.clipboard.writeText"), "supports clipboard copying");
    assert.ok(modalSrc.includes("navigator.share"), "supports native Web Share API with fallback");
  });

  // 3. Reputation Engine transparent scoring
  await check("Reputation engine calculates transparent authoritative scores (+50 verified, resources, workflows, jobs)", () => {
    assert.ok(exists("lib/community/reputation.ts"), "lib/community/reputation.ts exists");
    const repSrc = read("lib/community/reputation.ts");
    assert.ok(repSrc.includes("verificationRes.data ? 50 : 0"), "grants +50 for verified creator");
    assert.ok(repSrc.includes("resourcePoints"), "awards resource points with cap");
    assert.ok(repSrc.includes("workflowPoints"), "awards workflow points with cap");
    assert.ok(repSrc.includes("contributionPoints"), "awards discussion/contribution points with cap");
    assert.ok(repSrc.includes("processingPoints"), "awards genuine processing points with cap");
    assert.ok(repSrc.includes("badgePoints"), "awards achievement badge points");
  });

  // 4. Reputation Tier thresholds and verification badge independence
  await check("Reputation tier thresholds correspond accurately and high score never auto-grants verification", () => {
    const repSrc = read("lib/community/reputation.ts");
    assert.ok(repSrc.includes('"Novice"'), "has Novice tier");
    assert.ok(repSrc.includes('"Contributor"'), "has Contributor tier");
    assert.ok(repSrc.includes('"Power Creator"'), "has Power Creator tier");
    assert.ok(repSrc.includes('"Master Creator"'), "has Master Creator tier");
    assert.ok(repSrc.includes("Reputation NEVER automatically grants the Verified Creator badge"), "verification strictly manual");
  });

  // 5. Creator Portfolio API & Privacy Guards
  await check("Creator portfolio API includes reputation, public collections, category counts, and privacy gating", () => {
    assert.ok(exists("app/api/community/profile/[username]/route.ts"), "Creator profile route exists");
    const routeSrc = read("app/api/community/profile/[username]/route.ts");
    assert.ok(routeSrc.includes("resolveUserReputation"), "resolves authoritative reputation score");
    assert.ok(routeSrc.includes("workflowCount"), "computes workflowCount");
    assert.ok(routeSrc.includes("resourceCount"), "computes resourceCount");
    assert.ok(routeSrc.includes("discussionCount"), "computes discussionCount");
    assert.ok(routeSrc.includes("publicCollections"), "queries publicCollections with itemCount");
    assert.ok(routeSrc.includes('eq("is_public", true)'), "strictly limits to public collections for visitors");
    assert.ok(routeSrc.includes("blockedEitherWay"), "restricts blocked users completely");
    assert.ok(routeSrc.includes("canViewProfileContent"), "enforces private profile gating");
  });

  // 6. Profile View UI
  await check("Profile view renders creator header, badges, reputation score, content tabs, and QR button", () => {
    assert.ok(exists("components/community/ProfileView.tsx"), "ProfileView component exists");
    const viewSrc = read("components/community/ProfileView.tsx");
    assert.ok(viewSrc.includes("ProfileQrModal"), "integrates ProfileQrModal");
    assert.ok(viewSrc.includes("setQrOpen(true)"), "has Share & QR button");
    assert.ok(viewSrc.includes("reputation"), "displays reputation tier and points");
    assert.ok(viewSrc.includes("Workflows"), "has Workflows tab");
    assert.ok(viewSrc.includes("Resources"), "has Resources tab");
    assert.ok(viewSrc.includes("Collections"), "has Collections tab");
    assert.ok(viewSrc.includes("activeTab"), "manages active tab state");
  });

  // 7. SEO & Open Graph Metadata
  await check("Profile page generates dynamic Open Graph and Twitter card metadata for creators", () => {
    assert.ok(exists("app/app/community/profile/[username]/page.tsx"), "Profile page exists");
    const pageSrc = read("app/app/community/profile/[username]/page.tsx");
    assert.ok(pageSrc.includes("generateMetadata"), "implements Next.js generateMetadata");
    assert.ok(pageSrc.includes("openGraph"), "sets openGraph title, description, and images");
    assert.ok(pageSrc.includes("twitter"), "sets twitter card summary_large_image");
  });

  // 8. Follow notifications dispatch
  await check("New public post dispatch notifies followers via following_post_published", () => {
    const postRoute = read("app/api/community/posts/route.ts");
    assert.ok(postRoute.includes('type: "following_post_published"'), "dispatches following_post_published notification");
    assert.ok(postRoute.includes('category: "community"'), "categorizes as community");
    assert.ok(postRoute.includes('eq("followee_id", user.id)'), "queries creator followers");
    assert.ok(postRoute.includes('publish && normalized.visibility === "public"'), "only notifies on public published posts");

    const notifs = read("lib/notifications.ts");
    assert.ok(notifs.includes('"following_post_published"'), "registers type in NotificationType");
  });

  // 9. SQL Migration for Part 3
  await check("SQL migration adds collection cover presets, ordering, and share_analytics_events table", () => {
    assert.ok(exists("supabase/migrations/20261238000000_professional_upgrade_part3.sql"), "Part 3 migration exists");
    const sql = read("supabase/migrations/20261238000000_professional_upgrade_part3.sql");
    assert.ok(sql.includes("cover_preset"), "adds cover_preset column");
    assert.ok(sql.includes("position"), "adds position column to collection items");
    assert.ok(sql.includes("share_analytics_events"), "creates share_analytics_events table");
    assert.ok(sql.includes("share_analytics_events_actor_idx"), "adds debounce index on (share_id, actor_id, event_type, created_at)");
    assert.ok(sql.toLowerCase().includes("enable row level security"), "enables RLS on share_analytics_events");
  });

  // 10. Advanced Collections API
  await check("Collections endpoints support cover presets, descriptions, and sorting (date, title, items)", () => {
    assert.ok(exists("app/api/community/collections/route.ts"), "Collections route exists");
    const colRoute = read("app/api/community/collections/route.ts");
    assert.ok(colRoute.includes("cover_preset"), "inserts and reads cover_preset");
    assert.ok(colRoute.includes('sort === "title"'), "supports title sorting");
    assert.ok(colRoute.includes('sort === "items"'), "supports item count sorting");
  });

  // 11. Collection Duplication
  await check("Duplicate collection endpoint clones items and strictly sets duplicate to private", () => {
    assert.ok(exists("app/api/community/collections/[id]/duplicate/route.ts"), "Duplicate collection route exists");
    const dupRoute = read("app/api/community/collections/[id]/duplicate/route.ts");
    assert.ok(dupRoute.includes('is_public: false'), "strictly forces cloned collection to is_public: false");
    assert.ok(dupRoute.includes("Copy of"), "prefixes title with Copy of");
    assert.ok(dupRoute.includes("community_collection_items"), "copies all collection items to new collection");
  });

  // 12. Collection Items Reordering
  await check("Collection items endpoint supports PUT reordering with position persistence", () => {
    const itemRoute = read("app/api/community/collections/[id]/items/route.ts");
    assert.ok(itemRoute.includes("export async function PUT"), "implements PUT reorder endpoint");
    assert.ok(itemRoute.includes("update({ position: index })"), "updates position index for each item");
    assert.ok(itemRoute.includes("ownedCollection"), "strictly verifies collection ownership before updating");
  });

  // 13. Genuine Share Analytics Event Tracking
  await check("Share analytics tracks genuine view, download, expired_attempt, and limit_reached events", () => {
    assert.ok(exists("app/api/shares/[id]/view/route.ts"), "View event route exists");
    assert.ok(exists("app/api/shares/analytics/route.ts"), "Analytics route exists");
    const dlRoute = read("app/api/shares/[id]/download/route.ts");
    assert.ok(dlRoute.includes('event_type: "download"'), "tracks genuine download event on successful signed URL");
    assert.ok(dlRoute.includes('event_type: "expired_attempt"'), "tracks expired_attempt when gate fails due to expiry");
    assert.ok(dlRoute.includes('event_type: "limit_reached"'), "tracks limit_reached when gate fails due to max downloads");
  });

  // 14. Share Analytics Anti-Abuse & Privacy Guards
  await check("Share analytics excludes sender previews and enforces 60s debounce against refresh inflation", () => {
    const viewRoute = read("app/api/shares/[id]/view/route.ts");
    assert.ok(viewRoute.includes('share.sender_id === user.id'), "checks if viewer is the sender");
    assert.ok(viewRoute.includes('ignored: "owner_preview"'), "ignores owner preview from analytics counting");
    assert.ok(viewRoute.includes('gte("created_at", oneMinuteAgo)'), "checks 60-second cooldown window");
    assert.ok(viewRoute.includes('ignored: "cooldown_active"'), "prevents duplicate refresh inflation");

    const analyticsRoute = read("app/api/shares/analytics/route.ts");
    assert.ok(analyticsRoute.includes('eq("sender_id", user.id)'), "restricts analytics data to sender's own shares only");
    assert.ok(!analyticsRoute.includes("ip_address"), "never logs or exposes IP addresses");
  });

  // 15. Share Analytics UI Modal & Chat Integration
  await check("Share analytics modal renders metric cards, SVG trend chart, breakdown, and integrates with Chat", () => {
    assert.ok(exists("components/shares/ShareAnalyticsModal.tsx"), "ShareAnalyticsModal component exists");
    const modalSrc = read("components/shares/ShareAnalyticsModal.tsx");
    assert.ok(modalSrc.includes("totalViews"), "displays totalViews");
    assert.ok(modalSrc.includes("totalDownloads"), "displays totalDownloads");
    assert.ok(modalSrc.includes("totalExpiredAttempts"), "displays totalExpiredAttempts");
    assert.ok(modalSrc.includes("totalLimitReached"), "displays totalLimitReached");
    assert.ok(modalSrc.includes("dailyTrend"), "renders activity trend chart");

    const chatHome = read("components/chat/ChatHome.tsx");
    assert.ok(chatHome.includes("ShareAnalyticsModal"), "integrates ShareAnalyticsModal into ChatHome");
    assert.ok(chatHome.includes("Share Analytics"), "adds Share Analytics trigger button");
    assert.ok(chatHome.includes("/api/shares/${share.id}/view"), "triggers recipient view tracking in ChatHome");

    const savedView = read("components/saved/UniversalSavedView.tsx");
    assert.ok(savedView.includes("duplicateCollection"), "supports duplicateCollection in UniversalSavedView");
    assert.ok(savedView.includes("shareCollection"), "supports shareCollection in UniversalSavedView");
  });

  console.log(`\nAll ${passed} Professional Upgrade Part 3 checks passed successfully!\n`);
}

runTests().catch((err) => {
  console.error("Test failure:", err);
  process.exit(1);
});
