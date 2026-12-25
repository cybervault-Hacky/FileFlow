/**
 * Temporary billing routing.
 *
 * Paid checkout is not live yet, so every payment-related CTA
 * (Upgrade to Pro, plan CTAs, checkout buttons) navigates to the
 * creative 404-style billing-unavailable page instead of opening
 * Razorpay. This is a frontend-only detour: pricing, plan
 * entitlements, credits, subscriptions and the /api/payments/*
 * backend are untouched, and the CheckoutModal components remain in
 * place so real billing can be reconnected by pointing these CTAs
 * back at the modal when the portal launches.
 *
 * The destination page is a FULLSCREEN experience built from the
 * real files of olivierlarose/creative-404 (Scene/Model ports +
 * the actual shards.glb and font, see components/billing/ATTRIBUTION.md):
 * a fixed inset-0, 100dvh black WebGL layer with glass shards and a
 * 3D "404", with FileFlow copy/links overlaid at the bottom. The
 * same component (mode "not-found") backs app/not-found.tsx, the
 * real global 404 error page.
 */
export const BILLING_UNAVAILABLE_PATH = "/app/billing-unavailable";
