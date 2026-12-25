import type { MetadataRoute } from "next";
import { TOOLS } from "@/lib/tools";

/** Public sitemap: the landing page plus one page per tool. Auth-walled
 *  app routes are intentionally excluded. */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: "/", lastModified: now, changeFrequency: "weekly", priority: 1 },
    ...TOOLS.map((t) => ({
      url: `/tools/${t.slug}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];
}
