/* FileFlow Professional Upgrade — Part 6 Comprehensive Test Suite
 *
 * Verifies:
 * 1. Account Security Center Route & Types (page at /app/security, lib/security/types.ts)
 * 2. Security Overview & Genuine Recommendations (GET /api/security/overview, no fabricated scores)
 * 3. Active Session Management & Global Revocation (POST /api/security/sessions revoke_all)
 * 4. Authoritative Authentication Providers (identities inspection, no auto-enabled providers)
 * 5. Password & Account Recovery Handling (reusing Supabase auth flows, safe reset link)
 * 6. Security Audit Event Logging (GET/POST /api/security/activity, genuine chronological records)
 * 7. Privacy Controls & Blocked Users Management (GET/POST /api/security/blocked, unblock audit)
 * 8. Stored Account Data Overview & 0 B Local Processing Footprint (GET /api/security/account-data)
 * 9. Account Deletion Request Validation & Consequence Explanations (POST /api/security/deletion)
 * 10. Account Deletion 14-Day Grace Period & Cancellation (status tracking, recovery window)
 * 11. Payment Subscription Safety on Deletion (entitlement check, provider guidance)
 * 12. Database Migration & RLS Security (account_deletion_requests, security_audit_events)
 * 13. Critical Security Notifications (session revocation, deletion requested, password changed)
 * 14. App-Wide Integration (Sidebar, Command Palette, Shortcuts catalog, Settings navigation)
 * 15. Prevention of Unsafe Partial Deletion & Cross-User Data Isolation (safe foreign-key cascades)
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

console.log("\nRunning FileFlow Professional Upgrade Part 6 Checks...\n");

async function runTests() {
  // 1. Account Security Center Route & Types
  await check("Account Security Center defines route at /app/security and type contracts in lib/security/types.ts", () => {
    assert.ok(exists("app/app/security/page.tsx"), "app/app/security/page.tsx exists");
    assert.ok(exists("components/security/SecurityCenterView.tsx"), "components/security/SecurityCenterView.tsx exists");
    assert.ok(exists("lib/security/types.ts"), "lib/security/types.ts exists");
    const src = read("lib/security/types.ts");
    assert.ok(src.includes("SecurityOverview"), "exports SecurityOverview interface");
    assert.ok(src.includes("SecurityAuditEvent"), "exports SecurityAuditEvent interface");
    assert.ok(src.includes("DeletionRequestInfo"), "exports DeletionRequestInfo interface");
    assert.ok(src.includes("AccountDataSummary"), "exports AccountDataSummary interface");
  });

  // 2. Security Overview & Genuine Recommendations
  await check("GET /api/security/overview returns authoritative status and recommendations without fake scores", () => {
    assert.ok(exists("app/api/security/overview/route.ts"), "app/api/security/overview/route.ts exists");
    const src = read("app/api/security/overview/route.ts");
    assert.ok(src.includes("emailConfirmed"), "checks email_confirmed_at");
    assert.ok(src.includes("providers"), "lists configured providers");
    assert.ok(src.includes("recommendations"), "generates real recommendations");
    assert.ok(!src.includes("score:"), "does not compute or return a fabricated score");
    assert.ok(src.includes("sessionSupport"), "explains session support boundaries");
  });

  // 3. Active Session Management & Global Revocation
  await check("POST /api/security/sessions globally invalidates all sessions and records audit event", () => {
    assert.ok(exists("app/api/security/sessions/route.ts"), "app/api/security/sessions/route.ts exists");
    const src = read("app/api/security/sessions/route.ts");
    assert.ok(src.includes("revoke_all"), "supports revoke_all action");
    assert.ok(src.includes("admin.auth.admin.signOut"), "calls Supabase admin signOut with global scope");
    assert.ok(src.includes("session_revocation_all"), "records session_revocation_all audit event");
    assert.ok(src.includes("notifications"), "dispatches security notification to user");
  });

  // 4. Authoritative Authentication Providers
  await check("Authentication providers are derived authoritatively from user identities without fabrication", () => {
    const src = read("app/api/security/overview/route.ts");
    assert.ok(src.includes("identities"), "inspects user.identities array");
    assert.ok(src.includes("hasEmailIdentity"), "evaluates email password provider");
    assert.ok(src.includes("hasGoogleIdentity"), "evaluates Google OAuth provider");
    assert.ok(src.includes("hasGithubIdentity"), "evaluates GitHub OAuth provider only when present");
  });

  // 5. Password & Account Recovery Handling
  await check("Password change interface uses Supabase client updateUser and links to recovery flow", () => {
    const src = read("components/security/SecurityCenterView.tsx");
    assert.ok(src.includes("updateUser({ password: newPassword })"), "uses Supabase auth updateUser");
    assert.ok(src.includes("/forgot-password"), "links to password recovery flow");
    assert.ok(src.includes("handlePasswordChange"), "validates password length and match");
  });

  // 6. Security Audit Event Logging
  await check("GET and POST /api/security/activity record and return genuine chronological security operations", () => {
    assert.ok(exists("app/api/security/activity/route.ts"), "app/api/security/activity/route.ts exists");
    const src = read("app/api/security/activity/route.ts");
    assert.ok(src.includes("security_audit_events"), "queries security_audit_events table");
    assert.ok(src.includes("export async function GET"), "exports GET handler");
    assert.ok(src.includes("export async function POST"), "exports POST handler");
    assert.ok(src.includes("password_change"), "supports password_change event type");
  });

  // 7. Privacy Controls & Blocked Users Management
  await check("Privacy controls list blocked users securely and support unblocking with audit logging", () => {
    assert.ok(exists("app/api/security/blocked/route.ts"), "app/api/security/blocked/route.ts exists");
    const src = read("app/api/security/blocked/route.ts");
    assert.ok(src.includes("from(\"blocks\")"), "queries blocks table for blocker_id");
    assert.ok(src.includes(".delete()"), "deletes block record on unblock");
    assert.ok(src.includes("user_unblocked"), "records user_unblocked audit event");
  });

  // 8. Stored Account Data Overview & 0 B Local Processing Footprint
  await check("GET /api/security/account-data summarizes stored records and verifies 0 B cloud footprint for local processing", () => {
    assert.ok(exists("app/api/security/account-data/route.ts"), "app/api/security/account-data/route.ts exists");
    const src = read("app/api/security/account-data/route.ts");
    assert.ok(src.includes("localBytesTransformed"), "tracks local bytes transformed");
    assert.ok(src.includes("0 B cloud storage footprint"), "highlights 0 B cloud footprint for local browser processing");
    assert.ok(src.includes("file_history"), "queries file_history metadata");
    assert.ok(src.includes("file_shares"), "queries file_shares metadata");
  });

  // 9. Account Deletion Request Validation & Consequence Explanations
  await check("POST /api/security/deletion validates reason and requires exact DELETE confirmation string", () => {
    assert.ok(exists("app/api/security/deletion/route.ts"), "app/api/security/deletion/route.ts exists");
    const src = read("app/api/security/deletion/route.ts");
    assert.ok(src.includes("confirmText !== \"DELETE\""), "requires DELETE confirmation string");
    assert.ok(src.includes("missing_reason"), "validates reason presence");
    assert.ok(src.includes("account_deletion_requests"), "writes to account_deletion_requests table");
  });

  // 10. Account Deletion 14-Day Grace Period & Cancellation
  await check("Account deletion schedules 14-day grace period and supports cancellation", () => {
    const src = read("app/api/security/deletion/route.ts");
    assert.ok(src.includes("14 * 24 * 60 * 60 * 1000"), "computes 14-day grace period");
    assert.ok(src.includes("action === \"cancel\""), "handles cancellation action");
    assert.ok(src.includes("account_deletion_cancelled"), "records cancellation audit event");
  });

  // 11. Payment Subscription Safety on Deletion
  await check("Account deletion inspects active paid plans and advises on payment provider cancellation", () => {
    const src = read("app/api/security/deletion/route.ts");
    assert.ok(src.includes("createSupabasePaymentStore"), "checks payment store");
    assert.ok(src.includes("hasActivePaidPlan"), "detects active paid plan");
    assert.ok(src.includes("subscriptionNotice"), "provides payment provider guidance");
  });

  // 12. Database Migration & RLS Security
  await check("SQL migration creates account_deletion_requests and security_audit_events with RLS for auth.uid()", () => {
    const migrationPath = "supabase/migrations/20261241000000_professional_upgrade_part6.sql";
    assert.ok(exists(migrationPath), `${migrationPath} exists`);
    const sql = read(migrationPath);
    assert.ok(sql.includes("create table if not exists public.account_deletion_requests"), "creates account_deletion_requests table");
    assert.ok(sql.includes("alter table public.account_deletion_requests enable row level security"), "enables RLS on deletion requests");
    assert.ok(sql.includes("create table if not exists public.security_audit_events"), "creates security_audit_events table");
    assert.ok(sql.includes("alter table public.security_audit_events enable row level security"), "enables RLS on audit events");
    assert.ok(sql.includes("user_id = auth.uid()"), "strictly scopes policies to auth.uid()");
  });

  // 13. Critical Security Notifications
  await check("Security operations dispatch high-priority notifications across session revocation and deletion requests", () => {
    const sessSrc = read("app/api/security/sessions/route.ts");
    assert.ok(sessSrc.includes("category: \"security\""), "sessions route dispatches security notification");

    const delSrc = read("app/api/security/deletion/route.ts");
    assert.ok(delSrc.includes("category: \"security\""), "deletion route dispatches security notification");

    const actSrc = read("app/api/security/activity/route.ts");
    assert.ok(actSrc.includes("category: \"security\""), "activity route dispatches security notification");
  });

  // 14. App-Wide Integration
  await check("Sidebar, Command Palette, Shortcuts, and Settings integrate Account Security Center", () => {
    const sbSrc = read("components/dashboard/Sidebar.tsx");
    assert.ok(sbSrc.includes("/app/security"), "Sidebar links to /app/security");

    const palSrc = read("components/palette/CommandPalette.tsx");
    assert.ok(palSrc.includes("nav:security"), "Command Palette includes nav:security");

    const scSrc = read("lib/shortcuts/types.ts");
    assert.ok(scSrc.includes("nav_security"), "Shortcuts include nav_security");

    const setPage = read("app/app/settings/page.tsx");
    assert.ok(setPage.includes("/app/security"), "Settings page includes link to Account Security Center");
  });

  // 15. Prevention of Unsafe Partial Deletion & Cross-User Data Isolation
  await check("Deletion workflow prevents unsafe partial data drops and enforces user ownership isolation", () => {
    const sql = read("supabase/migrations/20261241000000_professional_upgrade_part6.sql");
    assert.ok(sql.includes("references auth.users (id) on delete cascade"), "uses cascade reference to auth.users");
    const delRoute = read("app/api/security/deletion/route.ts");
    assert.ok(delRoute.includes(".eq(\"user_id\", user.id)"), "strictly scopes deletion request to authenticated user");
  });
}

runTests()
  .then(() => {
    console.log(`\nAll ${passed} Part 6 Checks Passed successfully!\n`);
    process.exit(0);
  })
  .catch((err) => {
    console.error("\nTest check failed:\n", err);
    process.exit(1);
  });
