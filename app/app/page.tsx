import DashboardHome from "@/components/dashboard/DashboardHome";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tools?: string }>;
}) {
  const { tools } = await searchParams;
  const initialFilter =
    tools === "image" ? "Image tools" : tools === "pdf" ? "PDF tools" : "All tools";
  return <DashboardHome key={initialFilter} initialFilter={initialFilter} />;
}
