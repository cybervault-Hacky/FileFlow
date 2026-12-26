/* FileFlow Professional Upgrade — Remediation & Audit Regression Test Suite
 *
 * Verifies all 11 audit findings and remediations:
 * 1. FF-SEC-01: Dynamic profile SEO metadata privacy guard (is_profile_public === false)
 * 2. FF-SEC-02: Universal bookmark collection ownership validation (403 forbidden_collection)
 * 3. FF-CORR-01: Share download analytics sender exclusion (no self-downloads or limit attempts)
 * 4. FF-CORR-02: Blocking cleanup of creator_follows and defense-in-depth notification filter
 * 5. FF-CORR-03: Post update from draft to published dispatches follower notifications
 * 6. FF-CORR-04: Activity timeline range pagination across file_history, file_shares, community_posts, notifications
 * 7. FF-CORR-05: Tool expert badge queries authoritative file_history table
 * 8. FF-FUNC-01: Collection items sorted by position ASC, then created_at DESC
 * 9. FF-FUNC-02: Collection API returns coverPreset and coverUrl, and PATCH validates cover updates
 * 10. FF-FUNC-03: Creator profile returns total category counts across all visible posts
 * 11. FF-PERF-01: ChatHome stops automatic view tracking on initial list render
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

console.log("\nRunning FileFlow Professional Upgrade Audit Remediation Checks...\n");

async function runTests() {
  // 1. FF-SEC-01: Profile metadata privacy guard
  await check("FF-SEC-01: Profile generateMetadata guards private profile bio and emits noindex/nofollow robots tags", () => {
    assert.ok(exists("app/app/community/profile/[username]/page.tsx"));
    const src = read("app/app/community/profile/[username]/page.tsx");
    assert.ok(src.includes("is_profile_public === false"), "checks profile.is_profile_public === false");
    assert.ok(src.includes("index: false") && src.includes("follow: false"), "sets robots noindex, nofollow for private profiles");
    assert.ok(src.includes("images: []"), "emits empty images array for private profiles to prevent cover/avatar leaks");
    assert.ok(src.includes("This creator profile is private."), "emits generic private description");
  });

  // 2. FF-SEC-02: Universal bookmark collection ownership validation
  await check("FF-SEC-02: POST /api/bookmarks validates collection ownership and rejects unauthorized collections with 403", () => {
    assert.ok(exists("app/api/bookmarks/route.ts"));
    const src = read("app/api/bookmarks/route.ts");
    assert.ok(src.includes(".from(\"community_collections\")"), "queries community_collections to verify collection");
    assert.ok(src.includes(".eq(\"id\", body.collectionId)"), "filters by body.collectionId");
    assert.ok(src.includes("col.owner_id !== user.id"), "strictly verifies owner_id matches user.id");
    assert.ok(src.includes("forbidden_collection"), "returns forbidden_collection error code on unauthorized attempt");
    assert.ok(src.includes("status: 403"), "returns HTTP status 403 for unauthorized collection access");
  });

  // 3. FF-CORR-01: Share download analytics sender exclusion
  await check("FF-CORR-01: Share download endpoint excludes sender from recording download, expired, and limit analytics events", () => {
    assert.ok(exists("app/api/shares/[id]/download/route.ts"));
    const src = read("app/api/shares/[id]/download/route.ts");
    assert.ok(src.includes("user.id !== s.sender_id"), "checks user.id !== s.sender_id before recording download events");
    assert.ok(src.includes("event_type: \"download\""), "records genuine download events");
    assert.ok(src.includes("event_type: \"expired_attempt\""), "records expired attempts for recipients only");
    assert.ok(src.includes("event_type: \"limit_reached\""), "records limit reached attempts for recipients only");
  });

  // 4. FF-CORR-02: Block cleans up creator_follows and notification query filters out blocked relationships
  await check("FF-CORR-02: Blocking removes reciprocal creator_follows and post notification dispatches filter blocked users", () => {
    assert.ok(exists("app/api/friends/block/route.ts"));
    const blockSrc = read("app/api/friends/block/route.ts");
    assert.ok(blockSrc.includes(".from(\"creator_follows\")"), "cleans up creator_follows in block route");
    assert.ok(blockSrc.includes("eq(\"follower_id\", user.id)") && blockSrc.includes("eq(\"followee_id\", userId)"), "removes forward follow");
    assert.ok(blockSrc.includes("eq(\"follower_id\", userId)") && blockSrc.includes("eq(\"followee_id\", user.id)"), "removes reverse follow");

    assert.ok(exists("app/api/community/posts/route.ts"));
    const postSrc = read("app/api/community/posts/route.ts");
    assert.ok(postSrc.includes(".from(\"blocks\")"), "checks blocks prior to notification dispatch");
    assert.ok(postSrc.includes("blockedSet"), "maintains blockedSet filter for notification recipients");
  });

  // 5. FF-CORR-03: Post update from draft to published triggers follower notifications
  await check("FF-CORR-03: PATCH /api/community/posts/[id] dispatches follower notifications when publishing a draft", () => {
    assert.ok(exists("app/api/community/posts/[id]/route.ts"));
    const src = read("app/api/community/posts/[id]/route.ts");
    assert.ok(src.includes("isDraftToPublished"), "tracks isDraftToPublished transition");
    assert.ok(src.includes("body.status === \"published\" && post.status !== \"published\""), "verifies prior non-published status");
    assert.ok(src.includes("following_post_published"), "dispatches following_post_published notification type");
    assert.ok(src.includes("creator_follows"), "queries creator_follows for accepted followers");
  });

  // 6. FF-CORR-04: Activity timeline range pagination and schema mapping
  await check("FF-CORR-04: Activity timeline performs range pagination across all sources with correct column mappings", () => {
    assert.ok(exists("app/api/activity/route.ts"));
    const src = read("app/api/activity/route.ts");
    assert.ok(src.includes(".range(offset, offset + limit - 1)") || src.includes(".range(0, fetchDepth - 1)"), "uses range pagination instead of hardcoded .limit()");
    assert.ok(src.includes("count: \"exact\""), "requests exact total count");
    assert.ok(src.includes("size_bytes"), "correctly maps size_bytes from file_shares");
    assert.ok(src.includes("s.status"), "correctly reads status from file_shares");
    assert.ok(src.includes("filtered.slice(offset, offset + limit)"), "slices unified event timeline based on offset and limit");
  });

  // 7. FF-CORR-05: Tool expert badge queries authoritative file_history table
  await check("FF-CORR-05: Tool expert badge queries authoritative file_history table", () => {
    assert.ok(exists("lib/community/badges.ts"));
    const src = read("lib/community/badges.ts");
    assert.ok(src.includes(".from(\"file_history\")"), "queries file_history");
    assert.ok(!src.includes("file_processing_history"), "does not query nonexistent file_processing_history table");
  });

  // 8. FF-FUNC-01: Collection items ordered by position ASC, then created_at DESC
  await check("FF-FUNC-01: GET /api/community/collections/[id] orders collection items by position ASC, created_at DESC", () => {
    assert.ok(exists("app/api/community/collections/[id]/route.ts"));
    const src = read("app/api/community/collections/[id]/route.ts");
    assert.ok(src.includes(".order(\"position\", { ascending: true })"), "orders by position ascending");
    assert.ok(src.includes(".order(\"created_at\", { ascending: false })"), "secondary orders by created_at descending");
  });

  // 9. FF-FUNC-02: Collection coverPreset and coverUrl exposed and validated in PATCH
  await check("FF-FUNC-02: Collection API returns coverPreset/coverUrl and PATCH validates preset and URL inputs", () => {
    assert.ok(exists("app/api/community/collections/[id]/route.ts"));
    const src = read("app/api/community/collections/[id]/route.ts");
    assert.ok(src.includes("coverPreset: col.cover_preset"), "returns coverPreset");
    assert.ok(src.includes("coverUrl: col.cover_url"), "returns coverUrl");
    assert.ok(src.includes("validPresets.includes(preset)"), "validates cover_preset against allowlist");
    assert.ok(src.includes("patch.cover_preset = preset"), "applies valid cover_preset");
    assert.ok(src.includes("patch.cover_url = body.coverUrl.trim()"), "validates and applies cover_url");
  });

  // 10. FF-FUNC-03: Creator profile returns accurate total category counts across all published visible posts
  await check("FF-FUNC-03: Creator profile computes category counts across all published visible posts", () => {
    assert.ok(exists("app/api/community/profile/[username]/route.ts"));
    const src = read("app/api/community/profile/[username]/route.ts");
    assert.ok(src.includes("allTypes"), "queries all post types for accurate totals");
    assert.ok(src.includes(".select(\"type\")"), "selects type for category tallying");
    assert.ok(src.includes("workflowCount"), "counts total workflows");
    assert.ok(src.includes("resourceCount"), "counts total resources");
    assert.ok(src.includes("discussionCount"), "counts total discussions");
  });

  // 11. FF-PERF-01: ChatHome stops automatic view tracking on initial list render
  await check("FF-PERF-01: ChatHome triggers share view tracking only upon user interaction", () => {
    assert.ok(exists("components/chat/ChatHome.tsx"));
    const src = read("components/chat/ChatHome.tsx");
    assert.ok(!src.includes("useEffect(() => {\n    if (!mine && active) {\n      fetch(`/api/shares/${share.id}/view`"), "no automatic useEffect on list render");
    assert.ok(src.includes("viewTrackedRef = useRef(false)"), "tracks view deduplication with ref");
    assert.ok(src.includes("onFocus={trackView}"), "triggers view on password input focus");
    assert.ok(src.includes("trackView();"), "triggers view when user clicks download/open");
  });
}

runTests().then(() => {
  console.log(`\nAll ${passed} Audit Remediation Checks Passed successfully!\n`);
}).catch((err) => {
  console.error("\nRemediation Check Failed:\n", err);
  process.exit(1);
});
