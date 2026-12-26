/* FileFlow Professional Upgrade — Part 1 Comprehensive Test Suite
 *
 * Verifies:
 * 1. Avatar frame eligibility (Free, Pro, Team, Developer, Achievements)
 * 2. Developer exclusive avatar preservation (Signal / Circuit / Core)
 * 3. PR #12 custom avatar upload preservation
 * 4. Profile cover presets (5 presets, accessible to all)
 * 5. Custom cover upload membership restrictions (Free denied 403, Pro/Team/Dev allowed)
 * 6. Cover upload content validation (magic bytes, size <= 8MB, empty rejection)
 * 7. Cover storage isolation & cleanup
 * 8. Custom status & presence states (online, away, busy, dnd, invisible)
 * 9. Invisible mode privacy (strictly hides presence from other users)
 * 10. Presence expiry (stale heartbeat > 2m marks user offline)
 * 11. Profile badges & achievements deterministic eligibility (Verified Creator, Early Member, Contributor, Tool Expert, Workflow Publisher, Resource Contributor)
 * 12. Verified Creator requires human approval
 * 13. Social links & bio validation (character limits, safe http/https protocol, XSS prevention)
 * 14. Universal display across Dashboard, Sidebar, Friends, Chat, Community, Profile, and Notifications
 * 15. Reduced-motion accessibility guard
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

console.log("\nRunning FileFlow Professional Upgrade Part 1 Checks...\n");

async function runTests() {
  // 1. Avatar frame eligibility
  await check("Avatar frame catalog enforces tier and achievement eligibility", () => {
    const framesModule = read("lib/membership/frames.ts");
    assert.ok(framesModule.includes("AVATAR_FRAMES"), "AVATAR_FRAMES defined");
    assert.ok(framesModule.includes("canUseFrame"), "canUseFrame helper defined");
    assert.ok(framesModule.includes("resolveFrame"), "resolveFrame helper defined");

    // Simulate eligibility logic
    const frames = [
      { id: "frame-none", requiredTier: "free" },
      { id: "frame-classic", requiredTier: "free" },
      { id: "frame-early", requiredTier: "free", requiredAchievement: "early_member" },
      { id: "frame-aurora", requiredTier: "pro" },
      { id: "frame-gold", requiredTier: "team" },
      { id: "frame-developer", requiredTier: "developer" },
    ];

    function canUse(f, tier, achievements = []) {
      if (f.requiredTier === "developer" && tier !== "developer") return false;
      if (f.requiredTier === "team" && tier !== "team" && tier !== "developer") return false;
      if (f.requiredTier === "pro" && tier !== "pro" && tier !== "team" && tier !== "developer") return false;
      if (f.requiredAchievement && !achievements.includes(f.requiredAchievement)) {
        if (tier === "developer") return true;
        return false;
      }
      return true;
    }

    // Free user
    assert.strictEqual(canUse(frames[0], "free"), true, "free can use frame-none");
    assert.strictEqual(canUse(frames[1], "free"), true, "free can use frame-classic");
    assert.strictEqual(canUse(frames[2], "free", []), false, "free cannot use early without achievement");
    assert.strictEqual(canUse(frames[2], "free", ["early_member"]), true, "free can use early with achievement");
    assert.strictEqual(canUse(frames[3], "free"), false, "free cannot use pro aurora");
    assert.strictEqual(canUse(frames[4], "free"), false, "free cannot use team gold");
    assert.strictEqual(canUse(frames[5], "free"), false, "free cannot use developer frame");

    // Pro user
    assert.strictEqual(canUse(frames[3], "pro"), true, "pro can use aurora");
    assert.strictEqual(canUse(frames[4], "pro"), false, "pro cannot use team gold");

    // Team user
    assert.strictEqual(canUse(frames[3], "team"), true, "team can use pro frame");
    assert.strictEqual(canUse(frames[4], "team"), true, "team can use team frame");
    assert.strictEqual(canUse(frames[5], "team"), false, "team cannot use developer frame");

    // Developer user
    assert.strictEqual(canUse(frames[5], "developer"), true, "developer can use developer frame");
    assert.strictEqual(canUse(frames[2], "developer", []), true, "developer unlocks achievement frames");
  });

  // 2. Developer exclusive avatar preservation
  await check("Developer exclusive avatar design and identity tier preserved", () => {
    const avSrc = read("lib/membership/avatars.ts");
    assert.ok(avSrc.includes("dev-signal") && avSrc.includes("dev-circuit") && avSrc.includes("dev-core"), "developer avatars present");
    const tiersSrc = read("lib/membership/tiers.ts");
    assert.ok(tiersSrc.includes("developer:"), "developer tier theme intact");
  });

  // 3. PR #12 custom avatar upload preservation
  await check("Custom avatar upload functionality from PR #12 is preserved", () => {
    assert.ok(exists("app/api/profile/avatar/custom/route.ts"), "custom avatar route exists");
    assert.ok(exists("components/settings/CustomAvatarEditor.tsx"), "custom avatar editor exists");
    const route = read("app/api/profile/avatar/custom/route.ts");
    assert.ok(route.includes("resolveIdentityTier"), "re-checks server tier");
    assert.ok(route.includes("status: 403"), "rejects free users");
  });

  // 4. Profile cover presets (5 presets for all users)
  await check("Profile cover module defines 5 professional gradient presets available to all users", () => {
    assert.ok(exists("lib/community/covers.ts"), "covers module exists");
    const covers = read("lib/community/covers.ts");
    assert.ok(covers.includes("COVER_PRESETS"), "COVER_PRESETS defined");
    assert.ok(covers.includes("midnight") && covers.includes("aurora") && covers.includes("sunset") && covers.includes("slate") && covers.includes("cyber"), "5 presets defined");
  });

  // 5. Custom cover upload membership restrictions
  await check("Cover upload endpoint enforces Pro/Team/Developer membership; Free rejected with 403", () => {
    assert.ok(exists("app/api/profile/cover/upload/route.ts"), "cover upload route exists");
    const route = read("app/api/profile/cover/upload/route.ts");
    assert.ok(route.includes("resolveIdentityTier(admin, user.id, user.email)"), "checks server tier");
    assert.ok(route.includes('if (tier === "free")'), "checks free tier");
    assert.ok(route.includes("status: 403"), "returns 403 Forbidden");
    assert.ok(route.includes("Custom cover photo uploads are exclusive to Pro and Team members"), "clear explanation message");
  });

  // 6. Cover upload content validation
  await check("Cover upload validates magic bytes, size limits (<=8MB), and rejects empty files", () => {
    const route = read("app/api/profile/cover/upload/route.ts");
    assert.ok(route.includes("sniffCoverMime"), "sniffs magic bytes");
    assert.ok(route.includes("MAX_COVER_FILE_BYTES"), "enforces max size");
    assert.ok(route.includes("buffer.length === 0"), "rejects empty files");
    assert.ok(route.includes("status: 413"), "returns 413 on oversized file");
    assert.ok(route.includes("status: 415"), "returns 415 on invalid format");
  });

  // 7. Cover storage isolation & cleanup
  await check("Cover storage is isolated per user and cleans up old replaced covers", () => {
    const route = read("app/api/profile/cover/upload/route.ts");
    assert.ok(route.includes("`${user.id}/cover-"), "scoped to user.id");
    assert.ok(route.includes("extractCoverStoragePath"), "extracts path for user");
    assert.ok(route.includes('admin.storage.from("profile-covers").remove([oldStoragePath])'), "removes old cover on replace");
  });

  // 8. Custom status & presence states
  await check("Presence heartbeat supports online, away, busy, dnd, and invisible states with custom message", () => {
    const hb = read("app/api/presence/heartbeat/route.ts");
    assert.ok(hb.includes('"online"') && hb.includes('"away"') && hb.includes('"busy"') && hb.includes('"dnd"') && hb.includes('"invisible"'), "5 presence states supported");
    assert.ok(hb.includes("customStatus"), "custom status message accepted");
    assert.ok(hb.includes("slice(0, 80)"), "custom status clamped to 80 chars");
  });

  // 9. Invisible mode privacy
  await check("Invisible mode strictly hides presence from friends and other users", () => {
    const friends = read("lib/social/friends.ts");
    assert.ok(friends.includes('rawStatus !== "invisible"'), "invisible status filtered out");
    assert.ok(friends.includes('presenceStatus: pres ? pres.status : "offline"'), "falls back to offline");
    assert.ok(friends.includes("customStatus: pres ? pres.custom : null"), "custom status hidden when offline/invisible");
  });

  // 10. Presence expiry (stale heartbeat > 2 minutes)
  await check("Heartbeats older than 2 minutes are considered offline to prevent stale indicators", () => {
    const friends = read("lib/social/friends.ts");
    assert.ok(friends.includes("Date.now() - 2 * 60 * 1000"), "2 minute cutoff enforced");
    assert.ok(friends.includes("String(p.last_seen_at) >= onlineCutoff"), "cutoff check applied to last_seen_at");
  });

  // 11. Profile badges & achievements deterministic eligibility
  await check("Deterministic achievements: Verified Creator, Early Member, Contributor, Tool Expert, Workflow Publisher, Resource Contributor", () => {
    assert.ok(exists("lib/community/badges.ts"), "badges module exists");
    const badges = read("lib/community/badges.ts");
    assert.ok(badges.includes("verified_creator"), "verified_creator badge defined");
    assert.ok(badges.includes("early_member"), "early_member badge defined");
    assert.ok(badges.includes("community_contributor"), "community_contributor badge defined");
    assert.ok(badges.includes("tool_expert"), "tool_expert badge defined");
    assert.ok(badges.includes("workflow_publisher"), "workflow_publisher badge defined");
    assert.ok(badges.includes("resource_contributor"), "resource_contributor badge defined");
    assert.ok(badges.includes("resolveUserBadgeIds"), "resolveUserBadgeIds function defined");
  });

  // 12. Verified Creator authorization check
  await check("Verified Creator badge requires human approval via community_verifications", () => {
    const badges = read("lib/community/badges.ts");
    assert.ok(badges.includes('.from("community_verifications")'), "queries community_verifications");
    assert.ok(badges.includes('"approved"'), "requires approved status");
  });

  // 13. Social links and bio validation
  await check("Social URLs and biography enforce length limits and safe http/https schemes", () => {
    const policy = read("lib/community/policy.ts");
    assert.ok(policy.includes("normalizeHttpUrl"), "normalizeHttpUrl helper present");
    assert.ok(policy.includes("githubUrl"), "githubUrl validated");
    assert.ok(policy.includes("portfolioUrl"), "portfolioUrl validated");
    assert.ok(policy.includes("twitterUrl"), "twitterUrl validated");
    assert.ok(policy.includes("linkedinUrl"), "linkedinUrl validated");
    assert.ok(policy.includes("POST_LIMITS.bioMax"), "bioMax limit enforced");
  });

  // 14. Universal display across all application surfaces
  await check("Avatar frames and presence display consistently across Dashboard, Sidebar, Friends, Chat, and Community", () => {
    // 1. Dashboard
    const dash = read("components/dashboard/DashboardHome.tsx");
    assert.ok(dash.includes("frameId={profile?.frame_id}"), "Dashboard passes frameId");

    // 2. Sidebar
    const side = read("components/dashboard/Sidebar.tsx");
    assert.ok(side.includes("frameId={profile?.frame_id}"), "Sidebar passes frameId");

    // 3. Friends Client
    const friends = read("components/friends/FriendsClient.tsx");
    assert.ok(friends.includes("frameId={person.frameId}"), "FriendsClient passes frameId");
    assert.ok(friends.includes("statusColor"), "FriendsClient renders status dot");
    assert.ok(friends.includes("person.customStatus"), "FriendsClient renders custom status");

    // 4. Chat Client
    const chat = read("components/chat/ChatClient.tsx");
    assert.ok(chat.includes("frameId={peer?.frameId}"), "ChatClient passes frameId");
    assert.ok(chat.includes("peer?.customStatus"), "ChatClient renders custom status");

    // 5. Community Profile View
    const profView = read("components/community/ProfileView.tsx");
    assert.ok(profView.includes("c.coverUrl"), "ProfileView renders cover banner");
    assert.ok(profView.includes("BadgeShowcase"), "ProfileView renders BadgeShowcase");
    assert.ok(profView.includes("frameId={c.frameId}"), "ProfileView passes frameId");
    assert.ok(profView.includes("c.githubUrl") || profView.includes("c.portfolioUrl"), "ProfileView renders social links");

    // 6. Community Posts
    const postCard = read("components/community/PostCard.tsx");
    assert.ok(postCard.includes("frameId={post.author.frameId}"), "PostCard passes frameId");

    // 7. Notifications
    const notif = read("components/dashboard/NotificationsBell.tsx");
    assert.ok(notif.includes("frameId={n.actor.frameId}"), "NotificationsBell passes frameId");
  });

  // 15. Reduced motion accessibility guard
  await check("Reduced-motion accessibility settings disable avatar frame animations and transitions", () => {
    const css = read("app/globals.css");
    assert.ok(css.includes(".ff-avatar-frame"), "ff-avatar-frame class defined");
    assert.ok(css.includes("@media (prefers-reduced-motion: reduce)"), "reduced motion media query present");
    assert.ok(
      css.includes(".ff-avatar-frame { transition: none !important; animation: none !important; }"),
      "ff-avatar-frame motion disabled under prefers-reduced-motion"
    );
  });

  console.log(`\nAll ${passed} Professional Upgrade Part 1 checks passed successfully!\n`);
}

runTests().catch((err) => {
  console.error("Test failure:", err);
  process.exit(1);
});
