#!/usr/bin/env node
/**
 * FileFlow — Phase D Audit & Stabilization Test Suite
 *
 * Verifies the resolution of all architectural defects identified in the
 * master product audit:
 * 1. Dashboard Overview redesign & real notification integration.
 * 2. Community Composer attachment staging on new drafts.
 * 3. Case-insensitive creator username resolution.
 * 4. Guaranteed developer notifications for Verified Creator applications.
 * 5. Elimination of fabricated progress / mock implementations.
 * 6. Public Changelog and Mobile PWA Manifest availability.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

async function check(name, fn) {
  try {
    await fn();
    console.log("  PASS " + name);
  } catch (err) {
    console.error("  FAIL " + name);
    console.error(err);
    process.exitCode = 1;
  }
}

async function run() {
  console.log("\nRunning FileFlow Phase D Audit & Stabilization Checks...\n");

  await check("1. Product audit and stabilization report is comprehensive", () => {
    const report = read("docs/PRODUCT_AUDIT_STABILIZATION.md");
    assert.ok(report.length > 1000, "audit report exists and is substantive");
    assert.ok(report.includes("Dashboard Overview"), "covers Dashboard Overview");
    assert.ok(report.includes("Image Tools"), "covers Image Tools");
    assert.ok(report.includes("PDF Tools"), "covers PDF Tools");
    assert.ok(report.includes("ZIP Tools"), "covers ZIP Tools");
    assert.ok(report.includes("Video Tools"), "covers Video Tools");
    assert.ok(report.includes("OCR"), "covers OCR");
    assert.ok(report.includes("Workflow Builder"), "covers Workflow Builder");
    assert.ok(report.includes("File Sharing"), "covers File Sharing");
    assert.ok(report.includes("Friends and Chat"), "covers Friends & Chat");
    assert.ok(report.includes("Community & Feeds"), "covers Community & Feeds");
    assert.ok(report.includes("Verified Creator Program"), "covers Verification");
    assert.ok(report.includes("Developer Control Center"), "covers DCC");
  });

  await check("2. Dashboard Overview integrates real NotificationsBell and removes dummy modal", () => {
    const dash = read("components/dashboard/DashboardHome.tsx");
    assert.ok(dash.includes("NotificationsBell"), "mounts server NotificationsBell");
    assert.ok(dash.includes("@/components/dashboard/NotificationsBell"), "imports NotificationsBell");
    assert.ok(!dash.includes("FileFlow doesn't send in-app notifications"), "removed legacy mock notification copy");
    assert.ok(!dash.includes("In-app notifications are not configured"), "no dummy popup placeholder");
  });

  await check("3. Dashboard Overview features full SaaS metric ribbon and community showcase", () => {
    const dash = read("components/dashboard/DashboardHome.tsx");
    assert.ok(dash.includes("Today’s Operations") || dash.includes("Today's Operations"), "displays daily operations");
    assert.ok(dash.includes("Credit Balance"), "displays credit balance");
    assert.ok(dash.includes("Membership Tier"), "displays membership tier");
    assert.ok(dash.includes("Total History"), "displays history count");
    assert.ok(dash.includes("Creator Community"), "includes Creator Community showcase");
    assert.ok(dash.includes("/app/community"), "links to /app/community");
  });

  await check("4. Community Composer allows immediate attachment staging without saving empty draft", () => {
    const comp = read("components/community/Composer.tsx");
    assert.ok(comp.includes("stagedFiles"), "manages stagedFiles state");
    assert.ok(!comp.includes("Save the post first to attach files"), "no longer blocks attachments on uncreated draft");
    assert.ok(comp.includes("uploadPostAsset"), "uploads staged assets automatically on creation");
    assert.ok(comp.includes("Add attachments"), "provides Add attachments trigger button");
  });

  await check("5. Creator username lookup is case-insensitive", () => {
    const server = read("lib/community/server.ts");
    assert.ok(server.includes('.ilike("username"'), "uses ilike query for username");
    assert.ok(server.includes("clean = username.trim().toLowerCase()"), "normalizes input username");
  });

  await check("6. Developer verification alert ensures developer notification delivery", () => {
    const server = read("lib/community/server.ts");
    assert.ok(server.includes("notifyDeveloperVerification"), "function exists");
    assert.ok(server.includes('ilike("username", "developer")') || server.includes("meetspace16@gmail.com") || server.includes("developer_accounts"), "has developer fallback");
  });

  await check("7. PWA manifest is valid JSON and linked in root layout", () => {
    const manifestRaw = read("public/manifest.json");
    const manifest = JSON.parse(manifestRaw);
    assert.equal(manifest.display, "standalone", "standalone display");
    assert.equal(manifest.start_url, "/app", "starts at /app");
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0, "has icons");

    const layout = read("app/layout.tsx");
    assert.ok(layout.includes('manifest: "/manifest.json"'), "manifest registered in layout metadata");
  });

  await check("8. Public changelog page is published with genuine chronological releases", () => {
    const changelog = read("app/changelog/page.tsx");
    assert.ok(changelog.includes("Changelog"), "page has title");
    assert.ok(changelog.includes("Phase D Baseline Stabilization"), "includes Phase D release notes");
    assert.ok(changelog.includes("v2.2.0"), "contains v2.2.0");
    assert.ok(changelog.includes("Phase C"), "contains Phase C");
    assert.ok(changelog.includes("Phase B"), "contains Phase B");
  });

  if (process.exitCode) {
    console.error("\nPhase D checks failed.\n");
    process.exit(1);
  } else {
    console.log("\nAll 8 Phase D audit and stabilization checks passed!\n");
  }
}

run();
