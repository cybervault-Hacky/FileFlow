/* Social wiring checks (friends/chat/sharing/notifications/avatars).
   Static source assertions — the house style for cross-layer wiring. */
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

check("friend search is rate-limited, min-length, and never selects emails", () => {
  const src = read("app/api/friends/search/route.ts");
  assert.ok(src.includes("rateLimited"), "rate limiter present");
  assert.ok(src.includes("q.length < 2"), "min 2 chars enforced");
  assert.ok(src.includes('.neq("id", user.id)'), "self excluded");
  assert.ok(src.includes('.select("id")'), "only ids selected from profiles");
  const shaped = read("lib/social/friends.ts");
  assert.ok(!/select\([^)]*email/.test(shaped), "public profiles never select email");
});

check("friend lifecycle routes exist with duplicate/self/block guards", () => {
  for (const r of ["request", "respond", "cancel", "remove", "block", "unblock", "report"]) {
    assert.ok(fs.existsSync(path.join(root, "app/api/friends", r, "route.ts")), r);
  }
  const req = read("app/api/friends/request/route.ts");
  assert.ok(req.includes("cannot_add_self"), "self-request rejected");
  assert.ok(req.includes("isBlockedBetween"), "blocked pairs rejected");
  assert.ok(req.includes("request_exists"), "duplicates rejected");
  const resp = read("app/api/friends/respond/route.ts");
  assert.ok(resp.includes("requester_id !== fromUserId"), "only the recipient can respond");
});

check("chat is participants-only via accepted-friendship checks", () => {
  for (const rel of [
    "app/api/messages/route.ts",
    "app/api/messages/[userId]/route.ts",
    "app/api/shares/upload/route.ts",
  ]) {
    assert.ok(read(rel).includes("assertAcceptedFriends"), rel);
  }
  const readRoute = read("app/api/messages/read/route.ts");
  assert.ok(readRoute.includes("read_at"), "read receipts written server-side");
});

check("sharing uses the private bucket, MIME allowlist, signed URLs, revoke", () => {
  const chat = read("lib/social/chat.ts");
  assert.ok(chat.includes("SHARE_MIME_ALLOWLIST"), "type allowlist");
  assert.ok(chat.includes("SHARE_MAX_FILE_BYTES"), "configurable file limit");
  assert.ok(chat.includes("SHARE_QUOTA_BYTES"), "configurable quota");
  const up = read("app/api/shares/upload/route.ts");
  assert.ok(up.includes('from("shared-files")'), "private bucket upload");
  assert.ok(up.includes("quota_exceeded"), "quota enforced");
  const dl = read("app/api/shares/[id]/download/route.ts");
  assert.ok(dl.includes("createSignedUrl") && dl.includes("60"), "60s signed URLs");
  const rv = read("app/api/shares/[id]/revoke/route.ts");
  assert.ok(rv.includes("remove([s.storage_path])"), "revoke deletes stored object");
  const mig = read("supabase/migrations/20261226000000_credits_referrals_social.sql");
  assert.ok(mig.includes("'shared-files', false"), "bucket created private");
});

check("stored-copy honesty notice appears before upload", () => {
  assert.ok(read("components/chat/ChatClient.tsx").includes("uploads a private copy"), "thread notice");
  assert.ok(read("components/chat/ChatHome.tsx").includes("private stored copies"), "history notice");
});

check("realtime subscription cleans up; polling fallback present", () => {
  const src = read("components/chat/ChatClient.tsx");
  assert.ok(src.includes("postgres_changes"), "realtime channel");
  assert.ok(src.includes("removeChannel"), "cleanup on unmount");
  assert.ok(src.includes("8000"), "polling fallback interval");
});

check("notifications are genuine and wired to real events", () => {
  for (const rel of [
    "app/api/friends/request/route.ts",
    "app/api/friends/respond/route.ts",
    "app/api/messages/route.ts",
    "app/api/shares/upload/route.ts",
    "app/api/shares/[id]/revoke/route.ts",
  ]) {
    assert.ok(read(rel).includes("notifyUser"), rel);
  }
  const bell = read("components/dashboard/NotificationsBell.tsx");
  assert.ok(bell.includes("/api/notifications"), "bell reads real rows");
  const sidebar = read("components/dashboard/Sidebar.tsx");
  assert.ok(sidebar.includes("fetchSocialCounts"), "nav badges from server counts");
});

check("presence is heartbeat-based, never faked", () => {
  const friends = read("lib/social/friends.ts");
  assert.ok(friends.includes("2 * 60 * 1000"), "freshness window enforced server-side");
  assert.ok(read("components/social/PresenceHeartbeat.tsx").includes("sendHeartbeat"), "client heartbeat");
});

check("avatar selection re-validates tier server-side", () => {
  const api = read("app/api/profile/avatar/route.ts");
  assert.ok(api.includes("plan_entitlements"), "tier from real entitlements");
  assert.ok(api.includes("avatar_locked"), "locked rejected");
  assert.ok(api.includes("canUseAvatar"), "catalog gate applied");
});

check("no service role key can reach the browser bundle sources", () => {
  for (const rel of [
    "components/friends/FriendsClient.tsx",
    "components/chat/ChatClient.tsx",
    "components/chat/ChatHome.tsx",
    "components/dashboard/NotificationsBell.tsx",
    "lib/social/client.ts",
    "lib/social/chatClient.ts",
  ]) {
    assert.ok(!read(rel).includes("getSupabaseAdminClient"), rel);
    assert.ok(!read(rel).includes("SERVICE_ROLE"), rel);
  }
});

console.log(`All ${passed} social checks passed.`);
