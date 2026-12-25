/* Creative 404 billing page checks: FULLSCREEN page built from the real
   olivierlarose/creative-404 files (Scene/Model ports, shards.glb, font),
   payment CTAs route there with no payment activation, backend intact,
   easy reconnect, reduced-motion + accessibility, real global 404. */
const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));
const md5 = (rel) =>
  crypto.createHash("md5").update(fs.readFileSync(path.join(root, rel))).digest("hex");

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
  assert.ok(page.includes('mode="billing"'), "billing page renders billing mode");
});

check("page activates no payment: no Razorpay, no checkout API, no modal, no fake success", () => {
  const ui =
    read("components/billing/BillingUnavailable.tsx") +
    read("components/billing/Scene.tsx") +
    read("components/billing/Model.tsx") +
    read("app/app/billing-unavailable/page.tsx") +
    read("app/not-found.tsx");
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

check("FULLSCREEN breakout: fixed inset-0 100dvh layer covering the app shell", () => {
  const ui = read("components/billing/BillingUnavailable.tsx");
  for (const needle of [
    'position: "fixed"',
    "inset: 0",
    'height: "100dvh"',
    'width: "100vw"',
    "ssr: false",
  ]) {
    assert.ok(ui.includes(needle), needle);
  }
  // Scene loads client-only, exactly like the reference page.js.
  assert.ok(ui.includes('dynamic(() => import("@/components/billing/Scene")'), "reference dynamic import pattern");
});

check("real global 404 exists and shares the fullscreen scene (not-found mode)", () => {
  assert.ok(exists("app/not-found.tsx"), "app/not-found.tsx is the fullscreen 404 error page");
  const notFound = read("app/not-found.tsx");
  assert.ok(notFound.includes('mode="not-found"'), "not-found renders not-found mode");
  assert.ok(notFound.includes("BillingUnavailable"), "not-found reuses the creative-404 component");
  const ui = read("components/billing/BillingUnavailable.tsx");
  assert.ok(ui.includes("404 — Page Not Found"), "generic 404 pill copy");
  assert.ok(ui.includes("The link is broken"), "reference subtitle kept for the real 404");
  const matcher = read("middleware.ts");
  assert.ok(!matcher.includes("billing-unavailable"), "middleware matcher unchanged (no forced auth gate)");
});

check("reference real files in use: GLB + font byte-identical, Scene/Model values preserved", () => {
  assert.ok(exists("public/medias/shards.glb"), "real shards.glb copied");
  assert.strictEqual(md5("public/medias/shards.glb"), "933f805c05134deb26f4eccfb595c7ed", "shards.glb byte-identical to reference");
  assert.ok(exists("public/fonts/PPNeueMontreal-Regular.ttf"), "real reference font copied");
  assert.strictEqual(md5("public/fonts/PPNeueMontreal-Regular.ttf"), "31ef54609a15ba3eb2cfdd543d3bbdc1", "font byte-identical to reference");

  const scene = read("components/billing/Scene.tsx");
  for (const needle of ["Canvas", "orthographic", 'background: "black"', "zoom: 800", "directionalLight", "intensity={3}", "Environment", "Lightformer"]) {
    assert.ok(scene.includes(needle), "Scene: " + needle);
  }
  // No runtime HDR download: the original CDN preset failed offline in QA.
  assert.ok(!scene.includes('preset="city"'), "no CDN HDR preset fetch");
  assert.ok(!scene.includes("potsdamer"), "no remote HDR filename");

  const model = read("components/billing/Model.tsx");
  for (const needle of [
    '"/medias/shards.glb"',
    "useGLTF",
    "MeshTransmissionMaterial",
    "thickness={0.275}",
    "ior={1.8}",
    "chromaticAberration={0.75}",
    "Float",
    '"/fonts/PPNeueMontreal-Regular.ttf"',
    ">404<" ,
  ]) {
    assert.ok(model.includes(needle), "Model: " + needle);
  }
  // The reference's leva dev panel is not shipped in production.
  assert.ok(!model.includes('from "leva"'), "no leva import in shipped Model");
  assert.ok(!scene.includes('from "leva"'), "no leva import in shipped Scene");

  // Reference 3D dependencies present; dev-controls package absent.
  const pkg = JSON.parse(read("package.json"));
  for (const dep of ["three", "@react-three/fiber", "@react-three/drei"]) {
    assert.ok(dep in pkg.dependencies, "dependency present: " + dep);
  }
  assert.ok(!("leva" in pkg.dependencies), "leva not shipped");

  // Source credited, with the licence warning recorded.
  assert.ok(read("components/billing/BillingUnavailable.tsx").includes("olivierlarose/creative-404"), "reference credited");
  assert.ok(exists("components/billing/ATTRIBUTION.md"), "attribution file exists");
  assert.ok(read("components/billing/ATTRIBUTION.md").includes("no LICENSE"), "licence warning recorded");
});

check("accessibility: decorative WebGL, DOM fallback 404, reduced-motion safe", () => {
  const ui = read("components/billing/BillingUnavailable.tsx");
  assert.ok(ui.includes("prefers-reduced-motion"), "reduced-motion media check");
  assert.ok(ui.includes("useReducedMotion"), "framer-motion reduced-motion guard");
  assert.ok(ui.includes('aria-hidden="true"'), "decorative scene wrapper hidden from AT");
  assert.ok(ui.includes("404 error. "), "screen-reader 404 text in DOM copy");
  const model = read("components/billing/Model.tsx");
  assert.ok(model.includes("reduced"), "Model honours reduced motion (Float frozen)");
  const scene = read("components/billing/Scene.tsx");
  assert.ok(scene.includes("reduced"), "Scene passes reduced-motion state through");
});

console.log(`All ${passed} billing checks passed.`);
