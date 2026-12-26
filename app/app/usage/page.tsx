import type { Metadata } from "next";
import { StorageUsageCenter } from "@/components/usage/StorageUsageCenter";

export const metadata: Metadata = {
  title: "Storage & Usage Center — FileFlow",
  description: "Monitor cloud storage capacity, daily operations allowances, credits, and local privacy metrics.",
};

export default function UsagePage() {
  return <StorageUsageCenter />;
}
