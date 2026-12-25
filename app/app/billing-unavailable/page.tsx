import BillingUnavailable from "@/components/billing/BillingUnavailable";

/**
 * Temporary creative-404 billing page, shown only when a visitor
 * clicks a payment/upgrade CTA while paid checkout is not live yet.
 *
 * Fullscreen: BillingUnavailable breaks out of the dashboard shell
 * with a fixed inset-0, 100dvh layer (the reference repo's
 * full-viewport black scene), so it covers the sidebar instead of
 * sitting inside a card. The route itself stays under /app, so the
 * existing auth guarding is unchanged. No payment APIs are called
 * here; when real billing launches, the CTAs simply point back to
 * the existing checkout flow. The same fullscreen component backs
 * the real global 404 in app/not-found.tsx.
 */
export default function BillingUnavailablePage() {
  return <BillingUnavailable mode="billing" />;
}
