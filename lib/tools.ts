export type ToolSlug =
  | "image-converter"
  | "image-compressor"
  | "image-resizer"
  | "pdf-merger"
  | "pdf-splitter"
  | "file-converter";

export interface Tool {
  slug: ToolSlug;
  title: string;
  short: string;
  description: string;
  category: "Image tools" | "PDF tools" | "All tools";
  formats: string;
  accent: string;
  chip: string;
}

export const TOOLS: Tool[] = [
  {
    slug: "image-converter",
    title: "Image Converter",
    short: "PNG, JPG, WEBP & more",
    description:
      "Switch any image between popular formats in seconds — without losing the look you worked hard for.",
    category: "Image tools",
    formats: "PNG → JPG · WEBP · AVIF · SVG",
    accent: "#245BFF",
    chip: "PNG → JPG",
  },
  {
    slug: "image-compressor",
    title: "Image Compressor",
    short: "Smaller files, same quality",
    description:
      "Shrink oversized photos and screenshots for the web, email or uploads — with a quality slider you control.",
    category: "Image tools",
    formats: "JPG · PNG · WEBP",
    accent: "#0E9F6E",
    chip: "−82% size",
  },
  {
    slug: "image-resizer",
    title: "Image Resizer",
    short: "Exact dimensions, instantly",
    description:
      "Resize to pixel-perfect dimensions for social posts, documents or product pages. Lock the ratio or crop freehand.",
    category: "Image tools",
    formats: "PX · % · PRESETS",
    accent: "#F59E0B",
    chip: "1920 × 1080",
  },
  {
    slug: "pdf-merger",
    title: "PDF Merger",
    short: "Many PDFs, one document",
    description:
      "Combine contracts, invoices and chapters into a single tidy PDF. Reorder pages before you merge them.",
    category: "PDF tools",
    formats: "PDF + PDF → PDF",
    accent: "#E5484D",
    chip: "3 → 1 PDF",
  },
  {
    slug: "pdf-splitter",
    title: "PDF Splitter",
    short: "Extract exactly the pages you need",
    description:
      "Split a long PDF by page range or pull out a single page — clean output, nothing else attached.",
    category: "PDF tools",
    formats: "PDF → PAGES",
    accent: "#8E4EC6",
    chip: "P. 4–9",
  },
  {
    slug: "file-converter",
    title: "File Converter",
    short: "The universal drop zone",
    description:
      "Not sure which tool you need? Drop any file here and FileFlow will point you at the right workflow.",
    category: "All tools",
    formats: "ANY FILE",
    accent: "#111318",
    chip: "ANY → ANY",
  },
];

export const toolBySlug = (slug: string) =>
  TOOLS.find((t) => t.slug === slug) ?? TOOLS[5];

export interface Activity {
  name: string;
  type: string;
  tool: string;
  date: string;
  status: "Ready" | "Processing" | "Preview";
}

export const RECENT_ACTIVITY: Activity[] = [
  { name: "hero-banner-final.png", type: "PNG · 4.8 MB", tool: "Image Compressor", date: "Today, 09:41", status: "Ready" },
  { name: "Q3-report-pages.pdf", type: "PDF · 12 pages", tool: "PDF Splitter", date: "Today, 08:17", status: "Ready" },
  { name: "product-shot-03.jpg", type: "JPG · 6.2 MB", tool: "Image Converter", date: "Yesterday", status: "Ready" },
  { name: "contract-signed.pdf", type: "PDF · 3 pages", tool: "PDF Merger", date: "Yesterday", status: "Preview" },
  { name: "team-photo-raw.heic", type: "HEIC · 9.1 MB", tool: "Image Resizer", date: "Mon, 24 Nov", status: "Processing" },
];

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function fileKind(name: string): string {
  const ext = name.split(".").pop()?.toUpperCase() ?? "FILE";
  return ext.slice(0, 5);
}
