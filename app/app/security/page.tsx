import type { Metadata } from "next";
import { SecurityCenterView } from "@/components/security/SecurityCenterView";

export const metadata: Metadata = {
  title: "Account Security Center — FileFlow",
  description: "Manage account authentication methods, active sessions, privacy settings, and data security controls.",
};

export default function SecurityPage() {
  return <SecurityCenterView />;
}
