import type { Metadata } from "next";
import ActivityTimelineView from "@/components/activity/ActivityTimelineView";

export const metadata: Metadata = {
  title: "Unified Activity Timeline — FileFlow",
  description: "Chronological record of file operations, sharing events, community publications, and account events.",
};

export default function ActivityPage() {
  return <ActivityTimelineView />;
}
