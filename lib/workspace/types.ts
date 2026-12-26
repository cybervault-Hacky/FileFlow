import { TOOLS, type ToolSlug } from "@/lib/tools";

export interface WorkspaceItem {
  id: string;
  type: "tool" | "workflow" | "resource" | "link";
  title: string;
  url: string;
  description?: string;
  category?: string;
  toolSlug?: ToolSlug;
  addedAt: string;
}

export interface WorkspaceSection {
  id: string;
  userId: string;
  name: string;
  icon: string;
  position: number;
  items: WorkspaceItem[];
  createdAt: string;
  updatedAt: string;
}

export const VALID_TOOL_SLUGS = new Set<string>(TOOLS.map((t) => t.slug));

export const DEFAULT_PINNED_TOOLS: ToolSlug[] = [
  "image-converter",
  "pdf-merger",
  "image-compressor",
  "bulk-processor",
];

export const WORKSPACE_ICONS = [
  "folder",
  "layers",
  "image",
  "file-text",
  "zap",
  "sparkles",
  "workflow",
  "archive",
  "bookmark",
] as const;

export type WorkspaceIcon = (typeof WORKSPACE_ICONS)[number];
