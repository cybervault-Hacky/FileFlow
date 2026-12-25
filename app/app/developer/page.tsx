import DeveloperControlCenter from "@/components/admin/DeveloperControlCenter";

/**
 * Developer Control Center — dedicated platform administration page.
 * The /app layout retains the animated sidebar; navigation to this
 * page is shown only to the server-resolved Developer account, and
 * every /api/admin/* call re-verifies that entitlement server-side.
 */
export default function DeveloperPage() {
  return <DeveloperControlCenter />;
}
