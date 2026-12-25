import BillingUnavailable from "@/components/billing/BillingUnavailable";

/**
 * Temporary creative-404 billing page. Shown only when a visitor
 * clicks a payment/upgrade CTA while paid checkout is not live yet.
 * This intentionally does NOT replace the global Next.js 404 page,
 * and it calls no payment APIs. When real billing launches, CTAs
 * simply point back to the existing checkout flow.
 */
export default function BillingUnavailablePage() {
  return <BillingUnavailable />;
}
