/* Phase 4 Supabase integration logic verification. Run: npm run test:supabase
 * Compiles the pure parts of lib/supabase (+ lib/tools) to .test-build-supabase
 * (CommonJS), then exercises history building/mapping, auth error mapping,
 * route protection rules and profile helpers. These are UNIT tests — they do
 * not talk to a live Supabase project (none is provisioned yet; see README). */
const assert = require("node:assert");
const path = require("node:path");
const build = path.join(__dirname, "..", ".test-build-supabase");
const history = require(path.join(build, "supabase/history.js"));
const authErrors = require(path.join(build, "supabase/auth-errors.js"));
const routes = require(path.join(build, "supabase/routes.js"));
const profile = require(path.join(build, "supabase/profile.js"));

(async () => {
  let passed = 0;
  const t = async (name, fn) => { await fn(); passed++; console.log("  ok -", name); };

  /* ---- route protection ---- */
  await t("protected: /app, /app/settings, nested settings", async () => {
    assert.equal(routes.isProtectedPath("/app"), true);
    assert.equal(routes.isProtectedPath("/app/settings"), true);
    assert.equal(routes.isProtectedPath("/app/settings/anything"), true);
  });
  await t("public: landing, auth pages, all tool routes", async () => {
    for (const p of ["/", "/login", "/signup", "/forgot-password", "/reset-password", "/auth/callback",
      "/app/tools/image-converter", "/app/tools/pdf-merger", "/app/tools/file-converter"])
      assert.equal(routes.isProtectedPath(p), false, p);
  });
  await t("lookalikes are not protected: /application, /appx", async () => {
    assert.equal(routes.isProtectedPath("/application"), false);
    assert.equal(routes.isProtectedPath("/appx"), false);
    assert.equal(routes.isToolPath("/app/tools/pdf-splitter"), true);
    assert.equal(routes.isToolPath("/app/tools"), false);
  });
  await t("postLoginPath honours only safe same-site paths", async () => {
    assert.equal(routes.postLoginPath(null), "/app");
    assert.equal(routes.postLoginPath(undefined), "/app");
    assert.equal(routes.postLoginPath("/app/settings"), "/app/settings");
    assert.equal(routes.postLoginPath("/app/tools/pdf-merger"), "/app/tools/pdf-merger");
    assert.equal(routes.postLoginPath("https://evil.example/phish"), "/app");
    assert.equal(routes.postLoginPath("//evil.example"), "/app");
    assert.equal(routes.postLoginPath("/login"), "/app");
    assert.equal(routes.postLoginPath("/signup?done=1"), "/app");
  });

  /* ---- friendly auth errors ---- */
  await t("friendly errors: credentials, confirmation, duplicate, weak password", async () => {
    assert.match(authErrors.friendlyAuthError(new Error("Invalid login credentials")), /Incorrect email or password/);
    assert.match(authErrors.friendlyAuthError(new Error("Email not confirmed")), /confirm your email/i);
    assert.match(authErrors.friendlyAuthError("User already registered"), /already exists/i);
    assert.match(authErrors.friendlyAuthError(new Error("Password should be at least 6 characters")), /at least 6 characters/);
  });
  await t("friendly errors: rate limit, expiry, network, unknown passthrough", async () => {
    assert.match(authErrors.friendlyAuthError(new Error("Email rate limit exceeded")), /Too many attempts/);
    assert.match(authErrors.friendlyAuthError(new Error("JWT expired")), /session expired/i);
    assert.match(authErrors.friendlyAuthError(new Error("Failed to fetch")), /connection/);
    assert.equal(authErrors.friendlyAuthError(new Error("Something odd")), "Something odd");
    assert.match(authErrors.friendlyAuthError(null), /Something went wrong/);
  });
  await t("friendly errors: OAuth provider not configured / cancelled", async () => {
    assert.match(authErrors.friendlyAuthError(new Error("Unsupported provider: google")), /isn’t set up yet/);
    assert.match(authErrors.friendlyAuthError(new Error("Provider is not enabled on this server")), /Google sign-in isn’t set up yet/);
    assert.match(authErrors.friendlyAuthError(new Error("User cancelled OAuth flow")), /was cancelled/);
  });

  /* ---- history insert building ---- */
  await t("buildHistoryInsert: clean row, rounded non-negative sizes", async () => {
    const row = history.buildHistoryInsert("u1", {
      tool_type: "image-compressor",
      original_filename: "photo.png",
      output_filename: "photo.jpg",
      input_format: "png",
      output_format: "jpeg",
      file_size_before: 1234.6,
      file_size_after: 999.4,
    });
    assert.equal(row.user_id, "u1");
    assert.equal(row.status, "completed");
    assert.equal(row.file_size_before, 1235);
    assert.equal(row.file_size_after, 999);
  });
  await t("buildHistoryInsert: clamps junk sizes and truncates filenames", async () => {
    const row = history.buildHistoryInsert("u1", {
      tool_type: "pdf-merger",
      original_filename: "x".repeat(400),
      output_filename: null,
      input_format: "pdf",
      output_format: "pdf",
      file_size_before: -50,
      file_size_after: NaN,
    });
    assert.equal(row.original_filename.length, 255);
    assert.equal(row.output_filename, null);
    assert.equal(row.file_size_before, 0);
    assert.equal(row.file_size_after, null);
  });
  await t("recordProcessingHistory never throws and no-ops without client/user", async () => {
    const meta = { tool_type: "image-converter", original_filename: "a.png", output_filename: "a.jpg", input_format: "png", output_format: "jpeg", file_size_before: 10, file_size_after: 5 };
    assert.equal(await history.recordProcessingHistory(null, "u1", meta), false);
    assert.equal(await history.recordProcessingHistory({}, undefined, meta), false);
    const failing = { from: () => { throw new Error("boom"); } };
    assert.equal(await history.recordProcessingHistory(failing, "u1", meta), false);
  });

  /* ---- row mapping ---- */
  const baseRow = {
    id: "h1", user_id: "u1", original_filename: "scan.png", output_filename: "scan.jpg",
    tool_type: "image-converter", input_format: "png", output_format: "jpeg",
    file_size_before: 2048, file_size_after: 1024, status: "completed",
    created_at: "2026-12-24T10:30:00.000Z",
  };
  await t("mapHistoryRow: image row maps to Ready display with tool title", async () => {
    const d = history.mapHistoryRow(baseRow);
    assert.equal(d.outputName, "scan.jpg");
    assert.equal(d.toolTitle, "Image Converter");
    assert.equal(d.statusLabel, "Ready");
    assert.equal(d.isPdf, false);
    assert.match(d.dateLabel, /Dec 24/);
  });
  await t("mapHistoryRow: pdf failure, missing output falls back to original", async () => {
    const d = history.mapHistoryRow({ ...baseRow, tool_type: "pdf-splitter", output_filename: null, status: "failed", output_format: "pdf", input_format: "pdf" });
    assert.equal(d.outputName, "scan.png");
    assert.equal(d.toolTitle, "PDF Splitter");
    assert.equal(d.statusLabel, "Failed");
    assert.equal(d.isPdf, true);
  });
  await t("formatHistoryDate: invalid date → empty string", async () => {
    assert.equal(history.formatHistoryDate("not-a-date"), "");
  });
  await t("sizeSummary joins format and size, tolerates missing after-size", async () => {
    assert.equal(history.sizeSummary({ file_size_before: 100, file_size_after: 2048, output_format: "png" }), "PNG · 2.0 KB");
    assert.equal(history.sizeSummary({ file_size_before: 100, file_size_after: null, output_format: null }), "");
  });

  /* ---- profile helpers ---- */
  await t("initialsFor: two names, one name, empty, padded", async () => {
    assert.equal(profile.initialsFor("Alex Rivera"), "AR");
    assert.equal(profile.initialsFor("alex"), "A");
    assert.equal(profile.initialsFor(""), "FF");
    assert.equal(profile.initialsFor(null), "FF");
    assert.equal(profile.initialsFor("  Mary   Jane Watson "), "MW");
  });
  await t("defaultDisplayName: metadata wins, else email prefix", async () => {
    assert.equal(profile.defaultDisplayName({ email: "sam@example.com", user_metadata: {} }), "sam");
    assert.equal(profile.defaultDisplayName({ email: "sam@example.com", user_metadata: { display_name: "Sam K" } }), "Sam K");
  });

  /* Fake Supabase client recording the exact PostgREST chains used, so the
     profile write/read paths can be unit-tested without a live project. */
  const fakeClient = (plan) => {
    const calls = [];
    const chain = (result) => ({
      select: () => chain(result),
      eq: () => chain(result),
      maybeSingle: async () => result,
    });
    return {
      calls,
      from: () => ({
        select: () => chain(plan.selectResult),
        insert: (row) => { calls.push(["insert", row]); return chain(plan.insertResult); },
        upsert: (row, opts) => { calls.push(["upsert", row, opts]); return chain(plan.upsertResult); },
        update: (row) => { calls.push(["update", row]); return chain(plan.upsertResult); },
      }),
    };
  };
  const qaUser = { id: "11111111-1111-4111-8111-111111111111", email: "qa@fileflow.test", user_metadata: { display_name: "QA Tester" } };

  await t("updateDisplayName upserts the owner row, trimmed, onConflict id", async () => {
    const client = fakeClient({ upsertResult: { data: { id: qaUser.id, display_name: "New Name" }, error: null } });
    await profile.updateDisplayName(client, qaUser.id, "  New Name  ");
    assert.equal(client.calls.length, 1);
    assert.equal(client.calls[0][0], "upsert");
    assert.equal(client.calls[0][1].display_name, "New Name");
    assert.equal(client.calls[0][1].id, qaUser.id);
    assert.deepEqual(client.calls[0][2], { onConflict: "id" });
  });
  await t("updateDisplayName rejects blank and over-long names before any write", async () => {
    const client = fakeClient({ upsertResult: { data: { id: qaUser.id }, error: null } });
    await assert.rejects(profile.updateDisplayName(client, qaUser.id, "   "), /enter a display name/);
    await assert.rejects(profile.updateDisplayName(client, qaUser.id, "x".repeat(81)), /80 characters/);
    assert.equal(client.calls.length, 0);
  });
  await t("updateDisplayName throws when no row comes back (no silent 0-row success)", async () => {
    const client = fakeClient({ upsertResult: { data: null, error: null } });
    await assert.rejects(profile.updateDisplayName(client, qaUser.id, "Name"), /save your display name/);
    const errClient = fakeClient({ upsertResult: { data: null, error: { message: "row-level security" } } });
    await assert.rejects(profile.updateDisplayName(errClient, qaUser.id, "Name"), (e) => e && e.message === "row-level security");
  });
  await t("fetchOrCreateProfile returns null on select failure WITHOUT masking insert", async () => {
    const client = fakeClient({
      selectResult: { data: null, error: { code: "XX000", message: "boom" } },
      insertResult: { data: { id: qaUser.id, display_name: "QA Tester" }, error: null },
    });
    assert.equal(await profile.fetchOrCreateProfile(client, qaUser), null);
    assert.equal(client.calls.length, 0);
  });
  await t("fetchOrCreateProfile creates the row on a clean no-row result", async () => {
    const created = { id: qaUser.id, display_name: "QA Tester" };
    const client = fakeClient({
      selectResult: { data: null, error: null },
      insertResult: { data: created, error: null },
    });
    assert.deepEqual(await profile.fetchOrCreateProfile(client, qaUser), created);
    assert.equal(client.calls[0][0], "insert");
    assert.equal(client.calls[0][1].display_name, "QA Tester");
  });

  await t("friendlyAuthError reads message off plain PostgREST-style error objects", async () => {
    assert.match(authErrors.friendlyAuthError({ message: "JWT expired: bad token", code: "PGRST301" }), /session expired/i);
    assert.equal(authErrors.friendlyAuthError({ message: "custom db complaint" }), "custom db complaint");
    assert.match(authErrors.friendlyAuthError({ code: "42501" }), /Something went wrong/);
  });

  console.log(`\nAll ${passed} Supabase-layer checks passed.`);
})().catch((e) => { console.error("FAILED:", e); process.exit(1); });
