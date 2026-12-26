import type { Metadata } from "next";
import { OnboardingView } from "@/components/onboarding/OnboardingView";

export const metadata: Metadata = {
  title: "Smart Onboarding — FileFlow",
  description: "Explore FileFlow's core tools, collaboration capabilities, and setup your personalized workspace.",
};

export default function OnboardingPage() {
  return <OnboardingView />;
}
