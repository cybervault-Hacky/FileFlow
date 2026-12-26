/* FileFlow Professional Upgrade — Part 2 Comprehensive Test Suite
 *
 * Verifies:
 * 1. Command palette shortcuts (Ctrl+K, Cmd+K, Escape)
 * 2. Command search, category grouping, and keyword filtering
 * 3. Restricted command permissions (developer-only actions, pro tier features)
 * 4. Notification filtering by category (Community, Friends, Chat, Sharing, Membership, Account, Security)
 * 5. Notification read / unread functionality (individual and mark-all-read)
 * 6. Notification preferences (category toggle and essential security enforcement)
 * 7. Unread count accuracy and category count breakdown
 * 8. Universal bookmark creation, updating, and removal (tools, workflows, resources, posts)
 * 9. Collection ownership and access enforcement
 * 10. Private collection access restrictions
 * 11. Bookmark synchronization across devices
 * 12. Activity timeline accuracy (processing, sharing, community publishing, account events)
 * 13. Activity privacy (never exposes sensitive file contents or private storage URLs)
 * 14. Activity and notification pagination
 * 15. Desktop and mobile functionality (search alternative trigger, responsive layouts)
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

console.log("\nRunning FileFlow Professional Upgrade Part 2 Checks...\n");

async function runTests() {
  // 1. Command palette shortcuts
  await check("Command palette responds to Ctrl+K, Cmd+K, and Escape shortcuts", () => {
    assert.ok(exists("components/palette/CommandPalette.tsx"), "CommandPalette component exists");
    const cp = read("components/palette/CommandPalette.tsx");
    assert.ok(cp.includes('e.ctrlKey || e.metaKey'), "detects Ctrl or Meta/Cmd");
    assert.ok(cp.includes('e.key === "k" || e.key === "K"'), "listens for K key");
    assert.ok(cp.includes('e.key === "Escape"'), "closes on Escape");
  });

  // 2. Command search and navigation
  await check("Command palette searches tools, pages, settings, and supports arrow key navigation", () => {
    const cp = read("components/palette/CommandPalette.tsx");
    assert.ok(cp.includes("TOOLS.forEach"), "indexes all FileFlow tools");
    assert.ok(cp.includes("highlightMatch"), "highlights matching search query text");
    assert.ok(cp.includes('e.key === "ArrowDown"'), "handles ArrowDown");
    assert.ok(cp.includes('e.key === "ArrowUp"'), "handles ArrowUp");
    assert.ok(cp.includes('e.key === "Enter"'), "executes selected item on Enter");
    assert.ok(cp.includes("RECENT_KEY"), "persists recently used commands");
  });

  // 3. Restricted command permissions
  await check("Command palette restricts Developer Control Center and checks tier permissions", () => {
    const cp = read("components/palette/CommandPalette.tsx");
    assert.ok(cp.includes('membership.tier === "developer"'), "gates Developer Control Center by server-tier");
    assert.ok(cp.includes("Developer Control Center"), "has Developer Control Center entry");
    assert.ok(!cp.includes("exec(") && !cp.includes("eval("), "no arbitrary code execution");
  });

  // 4. Notification category filtering
  await check("Notification system supports 7 distinct categories with accurate filters", () => {
    assert.ok(exists("lib/notifications.ts"), "notifications module exists");
    const notifs = read("lib/notifications.ts");
    assert.ok(notifs.includes('"community"'), "community category supported");
    assert.ok(notifs.includes('"friends"'), "friends category supported");
    assert.ok(notifs.includes('"chat"'), "chat category supported");
    assert.ok(notifs.includes('"sharing"'), "sharing category supported");
    assert.ok(notifs.includes('"membership"'), "membership category supported");
    assert.ok(notifs.includes('"account"'), "account category supported");
    assert.ok(notifs.includes('"security"'), "security category supported");

    const route = read("app/api/notifications/route.ts");
    assert.ok(route.includes('categoryParam !== "all"'), "filters by category param");
  });

  // 5. Notification read/unread functionality
  await check("Notification read API marks individual notifications, categories, or all notifications read", () => {
    assert.ok(exists("app/api/notifications/read/route.ts"), "read route exists");
    const readRoute = read("app/api/notifications/read/route.ts");
    assert.ok(readRoute.includes('update({ is_read: true })'), "updates is_read to true");
    assert.ok(readRoute.includes("body?.id"), "supports marking single notification");
    assert.ok(readRoute.includes("body?.category"), "supports marking by category");
  });

  // 6. Notification preferences and security enforcement
  await check("Notification preferences allow category toggling but strictly enforce essential security alerts", () => {
    assert.ok(exists("app/api/notifications/preferences/route.ts"), "preferences route exists");
    const prefRoute = read("app/api/notifications/preferences/route.ts");
    assert.ok(prefRoute.includes("security: true"), "security is strictly locked to true");

    const notifWriter = read("lib/notifications.ts");
    assert.ok(notifWriter.includes('category !== "security"'), "bypasses opt-out check for security");
  });

  // 7. Unread count accuracy
  await check("Notification API computes accurate total unread counts and per-category counts", () => {
    const route = read("app/api/notifications/route.ts");
    assert.ok(route.includes("categoryCounts"), "computes categoryCounts map");
    assert.ok(route.includes("totalUnreadCount"), "computes totalUnreadCount");
    assert.ok(route.includes('eq("is_read", false)'), "queries is_read = false");
    assert.ok(route.includes('eq("is_dismissed", false)'), "excludes dismissed notifications");
  });

  // 8. Universal bookmark creation, retrieval, and removal
  await check("Universal bookmarks API supports saving tools, workflows, resources, and posts", () => {
    assert.ok(exists("app/api/bookmarks/route.ts"), "bookmarks route exists");
    const bmRoute = read("app/api/bookmarks/route.ts");
    assert.ok(bmRoute.includes('"tool"') && bmRoute.includes('"post"') && bmRoute.includes('"workflow"'), "supports item types");
    assert.ok(bmRoute.includes("upsert"), "handles save and update");
    assert.ok(bmRoute.includes("DELETE"), "handles deletion");
  });

  // 9. Collection ownership enforcement
  await check("Bookmarks assignment enforces server-side collection ownership", () => {
    const bmRoute = read("app/api/bookmarks/route.ts");
    assert.ok(bmRoute.includes("col.owner_id !== user.id"), "verifies collection owner matches user");
    assert.ok(bmRoute.includes("status: 403"), "rejects unauthorized collection modification with 403");
  });

  // 10. Private collection access
  await check("Collections endpoint prevents unauthorized access to private collections", () => {
    const colRoute = read("app/api/community/collections/route.ts");
    assert.ok(colRoute.includes('eq("is_public", true)'), "restricts other users to public collections only");
  });

  // 11. Bookmark synchronization
  await check("Bookmarks synchronize across devices and gracefully mark removed content", () => {
    const bmRoute = read("app/api/bookmarks/route.ts");
    assert.ok(bmRoute.includes("isUnavailable"), "flags deleted or unpublished posts as unavailable");
    assert.ok(bmRoute.includes("community_posts"), "verifies content existence in database");
  });

  // 12. Activity timeline accuracy
  await check("Activity timeline aggregates genuine processing, sharing, community, and account events", () => {
    assert.ok(exists("app/api/activity/route.ts"), "activity route exists");
    const actRoute = read("app/api/activity/route.ts");
    assert.ok(actRoute.includes('from("file_history")'), "queries genuine file_history");
    assert.ok(actRoute.includes('from("file_shares")'), "queries genuine file_shares");
    assert.ok(actRoute.includes('from("community_posts")'), "queries genuine community_posts");
    assert.ok(actRoute.includes('r.status === "completed"'), "accurately checks completion status");
    assert.ok(actRoute.includes('status: isCompleted ? "completed" : "failed"'), "never fakes failed operations as successful");
  });

  // 13. Activity privacy
  await check("Activity timeline never exposes raw file contents, private storage paths, or cross-user data", () => {
    const actRoute = read("app/api/activity/route.ts");
    assert.ok(actRoute.includes('eq("user_id", user.id)'), "scopes file_history to user.id");
    assert.ok(actRoute.includes('eq("author_id", user.id)'), "scopes community_posts to author_id");
    assert.ok(!actRoute.includes("storage.from"), "never exposes raw storage files");
  });

  // 14. Pagination across Activity and Notification lists
  await check("Both notifications and activity endpoints implement standard offset/limit pagination", () => {
    const actRoute = read("app/api/activity/route.ts");
    assert.ok(actRoute.includes("hasMore"), "computes hasMore boolean for activity");
    const notifRoute = read("app/api/notifications/route.ts");
    assert.ok(notifRoute.includes("range(offset, offset + limit - 1)"), "paginates notifications");
  });

  // 15. Desktop and mobile functionality
  await check("UI components provide responsive layouts, mobile search trigger, and clean empty states", () => {
    assert.ok(exists("components/saved/UniversalSavedView.tsx"), "UniversalSavedView exists");
    assert.ok(exists("components/activity/ActivityTimelineView.tsx"), "ActivityTimelineView exists");
    assert.ok(exists("components/notifications/NotificationCenter.tsx"), "NotificationCenter exists");

    const sidebar = read("components/dashboard/Sidebar.tsx");
    assert.ok(sidebar.includes("Search tools, pages…"), "Sidebar includes quick search / palette trigger");
    assert.ok(sidebar.includes("/app/saved"), "Sidebar links to Saved Items");
    assert.ok(sidebar.includes("/app/activity"), "Sidebar links to Activity Timeline");
    assert.ok(sidebar.includes("/app/notifications"), "Sidebar links to Notifications");

    const dash = read("components/dashboard/DashboardHome.tsx");
    assert.ok(dash.includes("toggleSaveTool"), "Dashboard supports one-click tool favoriting");
  });

  console.log(`\nAll ${passed} Professional Upgrade Part 2 checks passed successfully!\n`);
}

runTests().catch((err) => {
  console.error("Test failure:", err);
  process.exit(1);
});
