import type { Metadata } from "next";
import NotificationCenter from "@/components/notifications/NotificationCenter";

export const metadata: Metadata = {
  title: "Notification Center — FileFlow",
  description: "Review and manage all your FileFlow notifications and preferences.",
};

export default function NotificationsPage() {
  return <NotificationCenter />;
}
