import { redirect } from "next/navigation";

/**
 * Canonical invite URL host: /auth/signup?ref=CODE forwards to the real
 * signup page (/signup) preserving the referral code. Invitation links
 * use this path; the signup form itself lives at /signup.
 */
export default async function AuthSignupRedirect({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string; next?: string }>;
}) {
  const sp = await searchParams;
  const ref = typeof sp.ref === "string" ? sp.ref.trim() : "";
  const next = typeof sp.next === "string" ? sp.next : "";
  const params = new URLSearchParams();
  if (ref) params.set("ref", ref);
  if (next) params.set("next", next);
  const qs = params.toString();
  redirect(qs ? `/signup?${qs}` : "/signup");
}
