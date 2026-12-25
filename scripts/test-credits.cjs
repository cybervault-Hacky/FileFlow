/* Credit pricing + wiring checks. Compiles lib/credits/pricing.ts to
   .test-build-credits/ (see test:credits npm script). */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const pricing = require(path.join(__dirname, "..", ".test-build-credits", "pricing.js"));
const { estimateCost, sanitizeWorkload, CREDIT_PRICING } = pricing;

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("  PASS", name);
}

check("daily grant is exactly 20 and referral reward is 40", () => {
  assert.equal(CREDIT_PRICING.dailyGrant, 20);
  assert.equal(CREDIT_PRICING.referralReward, 40);
});

check("one small image costs the 8-credit base", () => {
  const e = estimateCost({ toolType: "image-converter", fileCount: 1, totalBytes: 800_000, imageWidth: 1200, imageHeight: 900, outputCount: 1 });
  assert.equal(e.total, 8);
});

check("multiple files cost more (3 small images = 8 + 2*4)", () => {
  const e = estimateCost({ toolType: "image-converter", fileCount: 3, totalBytes: 2_400_000, imageWidth: 1200, imageHeight: 900, outputCount: 3 });
  assert.equal(e.total, 8 + 8 + 4); // +4 outputs(2 extra *2)
});

check("large total size adds steps beyond the first 10 MiB", () => {
  const e = estimateCost({ toolType: "pdf-merger", fileCount: 1, totalBytes: 25 * 1024 * 1024, pdfPages: 5, outputCount: 1 });
  assert.equal(e.total, 8 + 4);
});

check("high-resolution image adds megapixel steps beyond 4 MP", () => {
  const e = estimateCost({ toolType: "image-resizer", fileCount: 1, totalBytes: 5_000_000, imageWidth: 4000, imageHeight: 3000, outputCount: 1 }); // 12 MP
  assert.equal(e.total, 8 + 4);
});

check("60-page PDF adds page steps beyond 10 pages", () => {
  const e = estimateCost({ toolType: "pdf-splitter", fileCount: 1, totalBytes: 9_000_000, pdfPages: 60, outputCount: 1 });
  assert.equal(e.total, 8 + 10);
});

check("split into many outputs charges per extra output", () => {
  const e = estimateCost({ toolType: "pdf-splitter", fileCount: 1, totalBytes: 9_000_000, pdfPages: 10, outputCount: 10 });
  assert.equal(e.total, 8 + 18);
});

check("breakdown lines always sum to the (uncapped) total", () => {
  const e = estimateCost({ toolType: "pdf-merger", fileCount: 4, totalBytes: 40 * 1024 * 1024, pdfPages: 80, outputCount: 2 });
  assert.equal(e.breakdown.reduce((s, l) => s + l.credits, 0), e.total);
});

check("extreme workloads are capped at 120 credits", () => {
  const e = estimateCost({ toolType: "pdf-merger", fileCount: 200, totalBytes: 2 * 1024 * 1024 * 1024, pdfPages: 100000, imageWidth: 100000, imageHeight: 100000, outputCount: 1000 });
  assert.equal(e.total, 120);
});

check("sanitizeWorkload clamps untrusted client numbers", () => {
  const w = sanitizeWorkload({ fileCount: 999999, totalBytes: -5, outputCount: 0 });
  assert.equal(w.fileCount, 200);
  assert.equal(w.totalBytes, 0);
  assert.equal(w.outputCount, 1);
});

check("server routes exist and are service-role only", () => {
  for (const f of ["quote", "reserve", "settle", "refund", "status"]) {
    const src = fs.readFileSync(path.join(__dirname, "..", "app", "api", "credits", f, "route.ts"), "utf8");
    assert.ok(src.includes("getSupabaseAdminClient"), f);
    assert.ok(!src.includes("process.env") || f === "status", f + " reads no raw env");
  }
});

check("workspaces confirm exact cost before processing and settle/refund", () => {
  const img = fs.readFileSync(path.join(__dirname, "..", "components", "tools", "ImageWorkspace.tsx"), "utf8");
  const pdf = fs.readFileSync(path.join(__dirname, "..", "components", "tools", "PdfWorkspace.tsx"), "utf8");
  const gate = fs.readFileSync(path.join(__dirname, "..", "components", "credits", "useCreditGate.tsx"), "utf8");
  for (const src of [img, pdf]) {
    assert.ok(src.includes("creditGate.ask"), "workspace asks gate");
    assert.ok(src.includes("creditSession.settle"), "settle on success");
    assert.ok(src.includes("creditSession.refund"), "refund on failure");
  }
  assert.ok(gate.includes("This operation costs"), "exact cost shown before deduction");
});

check("referral completion requires verification + first operation (server-side)", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "lib", "credits", "referral.ts"), "utf8");
  assert.ok(src.includes("email_confirmed_at"), "checks email verification server-side");
  assert.ok(src.includes("hasSuccessfulOperation"), "checks first successful operation");
  assert.ok(src.includes("self_referral"), "self-referral rejected");
  assert.ok(src.includes("ff_grant_referral_reward") || src.includes("grantReferralReward"), "atomic grant");
});

console.log(`All ${passed} credit checks passed.`);
