import ToolWorkspace from "@/components/tools/ToolWorkspace";
import { TOOLS } from "@/lib/tools";

export function generateStaticParams() {
  return TOOLS.map((t) => ({ slug: t.slug }));
}

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ToolWorkspace slug={slug} />;
}
