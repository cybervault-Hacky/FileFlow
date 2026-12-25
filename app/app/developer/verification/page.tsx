import VerificationCenter from "@/components/developer/VerificationCenter";

/**
 * Developer Verification Center — the dedicated Verified Creators tab
 * of the Developer Control Center. Rendered for anyone reaching the
 * URL, but every /api/developer/verification* call re-verifies the
 * Developer server-side; non-developers get the denied state.
 */
export default function DeveloperVerificationPage() {
  return <VerificationCenter />;
}
