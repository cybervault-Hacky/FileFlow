import type { Metadata } from "next";
import BillingUnavailable from "@/components/billing/BillingUnavailable";

export const metadata: Metadata = {
  title: "404 — Page not found | FileFlow",
  description: "This page could not be found. Head back to the FileFlow dashboard or explore the free tools.",
};

/**
 * The real global 404 error page: the fullscreen creative-404 scene
 * (reference shards + glass transmission + 3D "404" / "The link is
 * broken") shared with the temporary billing-unavailable route.
 */
export default function NotFound() {
  return <BillingUnavailable mode="not-found" />;
}
