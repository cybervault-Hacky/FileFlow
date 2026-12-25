/* Temporary billing-unavailable page checks: creative 404 routing for
   payment CTAs, no payment activation, backend intact, easy reconnect,
   accessibility (reduced motion), global 404 untouched. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("  PASS", name);
}

check("billing path constant is the dedicated /app/billing-unavailable route", () => {
  const src = read("lib/billing.ts");
  assert.ok(src.includes('BILLING_UNAVAILABLE_PATH = "/app/billing-unavailable"'), "constant value");
  assert.ok(exists("app/app/billing-unavailable/page.tsx"), "page route exists");
  assert.ok(exists("components/billing/BillingUnavailable.tsx"), "page component exists");
});

check("page copy: 404 billing portal not found, clear message, working nav actions", () => {
  const ui = read("components/billing/BillingUnavailable.tsx");
  for (const needle of [
    "Billing Portal Not Found",
    "payment portal",
    "hasn’t arrived yet",
    "Back to Dashboard",
    "Explore Free Tools",
    'href="/app"',
    'href="/app/tools/image-converter"',
  ]) {
    assert.ok(ui.includes(needle), needle);
  }
  const page = read("app/app/billing-unavailable/page.tsx");
  assert.ok(page.includes("BillingUnavailable"), "page renders the component");
});

check("page activates no payment: no Razorpay, no checkout API, no modal, no fake success", () => {
  const ui = read("components/billing/BillingUnavailable.tsx") + read("app/app/billing-unavailable/page.tsx");
  for (const banned of ["CheckoutModal", "/api/payments", "razorpay", "Razorpay", "createOrder", "checkoutOpen"]) {
    assert.ok(!ui.includes(banned), "must not contain: " + banned);
  }
});

check("every payment CTA routes to billing-unavailable; no checkout trigger remains", () => {
  const usageCard = read("components/dashboard/UsageCard.tsx");
  assert.ok(usageCard.includes("BILLING_UNAVAILABLE_PATH"), "UsageCard upgrade CTA uses the billing path");
  assert.ok(usageCard.includes("Upgrade to Pro"), "UsageCard CTA label preserved");
  const sections = read("components/landing/Sections.tsx");
  assert.ok(sections.includes("BILLING_UNAVAILABLE_PATH"), "landing Pro CTA uses the billing path");
  assert.ok(sections.includes("p.highlight ? BILLING_UNAVAILABLE_PATH"), "only the paid (highlighted) plan detours");
  // No shipped code path may open the checkout modal right now.
  for (const rel of ["components/dashboard/UsageCard.tsx", "components/landing/Sections.tsx"]) {
    assert.ok(!read(rel).includes("setCheckoutOpen(true)"), rel + " has no checkout trigger");
  }
});

check("payment backend and modal remain intact for instant reconnect", () => {
  for (const rel of [
    "components/payments/CheckoutModal.tsx",
    "app/api/payments/checkout/route.ts",
    "app/api/payments/verify/route.ts",
    "app/api/payments/webhook/route.ts",
    "lib/payments/plans.ts",
  ]) {
    assert.ok(exists(rel), rel + " still exists");
  }
  assert.ok(read("components/dashboard/UsageCard.tsx").includes("<CheckoutModal"), "UsageCard keeps the modal mounted");
  assert.ok(read("components/landing/Sections.tsx").includes("<CheckoutModal"), "landing keeps the modal mounted");
});

check("pricing, plans and entitlements untouched", () => {
  const plans = read("lib/payments/plans.ts");
  assert.ok(plans.includes("DEFAULT_MONTHLY_AMOUNT_CENTS = 800"), "Pro price unchanged ($8)");
  const sections = read("components/landing/Sections.tsx");
  assert.ok(sections.includes("Go Pro") && sections.includes("Talk to us"), "plan CTAs still labelled");
});

check("global 404 untouched; detour exists only on the billing route", () => {
  // No custom not-found page ships with this feature.
  assert.ok(!exists("app/not-found.tsx"), "no global not-found override added");
  assert.ok(!exists("app/app/not-found.tsx"), "no /app not-found override added");
  const matcher = read("middleware.ts");
  assert.ok(!matcher.includes("billing-unavailable"), "middleware matcher unchanged (no forced auth gate)");
});

check("animation is original, dependency-free and reduced-motion safe", () => {
  const ui = read("components/billing/BillingUnavailable.tsx");
  assert.ok(ui.includes("prefers-reduced-motion"), "reduced-motion media check");
  assert.ok(ui.includes("useReducedMotion"), "framer-motion reduced-motion guard");
  assert.ok(ui.includes('aria-hidden="true"'), "decorative canvas hidden from AT");
  assert.ok(ui.includes("getContext"), "canvas shard implementation");
  for (const banned of ["three", "@react-three", "leva", "shards.glb", "PPNeueMontreal"]) {
    assert.ok(!ui.includes(banned), "no copied reference assets/deps: " + banned);
  }
  assert.ok(ui.includes("olivierlarose/creative-404"), "reference credited in code comment");
  // No new dependencies were introduced for this feature.
  const pkg = JSON.parse(read("package.json"));
  for (const dep of ["three", "@react-three/fiber", "@react-three/drei", "leva", "matter-js"]) {
    assert.ok(!(dep in pkg.dependencies), "no new dependency: " + dep);
  }
});

console.log(`All ${passed} billing checks passed.`);
