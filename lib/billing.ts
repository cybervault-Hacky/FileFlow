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
 */
export const BILLING_UNAVAILABLE_PATH = "/app/billing-unavailable";
