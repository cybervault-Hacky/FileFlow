import type { Metadata } from "next";
import UniversalSavedView from "@/components/saved/UniversalSavedView";

export const metadata: Metadata = {
  title: "Saved Items & Bookmarks — FileFlow",
  description: "Centralized hub for favorite tools, saved workflows, resources, and custom collections.",
};

export default function SavedPage() {
  return <UniversalSavedView />;
}
