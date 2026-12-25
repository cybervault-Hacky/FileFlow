export type ToolSlug =
  | "image-converter"
  | "image-compressor"
  | "image-resizer"
  | "pdf-merger"
  | "pdf-splitter"
  | "file-converter"
  | "bulk-processor"
  | "image-editor"
  | "file-inspector"
  | "zip-creator"
  | "zip-extractor"
  | "pdf-editor"
  | "image-watermark"
  | "video-watermark"
  | "pdf-ocr"
  | "workflow-builder";

export interface Tool {
  slug: ToolSlug;
  title: string;
  short: string;
  description: string;
  category: "Image tools" | "PDF tools" | "Archive tools" | "Video tools" | "Automation tools" | "All tools";
  formats: string;
  accent: string;
  chip: string;
  /** Public SEO page copy (unique per tool). */
  seoDescription?: string;
  highlights?: string[];
  limitations?: string;
}

export const TOOLS: Tool[] = [
  {
    slug: "image-converter",
    title: "Image Converter",
    short: "PNG, JPG, WEBP & more",
    description:
      "Switch any image between popular formats in seconds — without losing the look you worked hard for.",
    category: "Image tools",
    formats: "JPG · PNG · WEBP",
    accent: "#245BFF",
    chip: "PNG → JPG",
    seoDescription: "Convert images between JPG, PNG and WebP in your browser. Files are decoded and re-encoded locally — your images are never uploaded, and conversion is lossless where the target format allows it.",
    highlights: ["JPG, PNG and WebP in both directions", "Transparent backgrounds preserved for PNG/WebP", "Batch-ready engine shared with the Bulk Processor"],
    limitations: "Formats your browser cannot decode (for example some HEIC photos on desktop) are rejected with a clear message instead of failing silently.",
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
    seoDescription: "Compress JPG and WebP photos with a quality slider you control, and see the exact byte saving before you download. Processing is 100% local in your browser.",
    highlights: ["Quality slider with live output preview", "Original vs compressed size and percentage saved", "Batch compression in the Bulk Processor with per-file target sizes"],
    limitations: "PNG compression is lossless, so savings are smaller than JPG/WebP — the tool shows the real numbers either way and never promises an exact output size.",
  },
  {
    slug: "image-resizer",
    title: "Image Resizer",
    short: "Exact dimensions, instantly",
    description:
      "Resize to pixel-perfect dimensions for social posts, documents or product pages. Lock the ratio or crop freehand.",
    category: "Image tools",
    formats: "PX · PRESETS",
    accent: "#F59E0B",
    chip: "1920 × 1080",
    seoDescription: "Resize images to exact pixel dimensions for social posts, documents and product pages. Lock the aspect ratio or stretch freely, with one-click standard sizes.",
    highlights: ["Exact width and height input with aspect-ratio lock", "Standard presets (256px to 1920px)", "Social-ready crops via the Image Editor presets"],
    limitations: "Upscaling beyond the source resolution interpolates pixels — the tool warns when output dimensions exceed sensible bounds.",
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
    seoDescription: "Merge multiple PDFs into one document in your browser, in exactly the order you choose. Files are combined locally with pdf-lib and never uploaded.",
    highlights: ["Drag-free reorder controls before merging", "Page counts verified after merging", "Large-document guardrails with clear messages"],
    limitations: "Password-protected PDFs cannot be merged because the browser PDF engine cannot open them.",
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
    seoDescription: "Extract exact page ranges from a PDF or split it into single pages. Written page-range syntax (for example 2–5, 8) with instant validation.",
    highlights: ["Page ranges and single pages", "One combined PDF or separate files", "Output page count verified before download"],
    limitations: "Scanned-page images are copied as-is; this tool does not run OCR (see the PDF Editor for page-level operations).",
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
    seoDescription: "Not sure which tool you need? The File Converter drop zone inspects your file and points you at the right FileFlow workflow for its type.",
    highlights: ["Automatic type detection", "Routes images to image tools and PDFs to PDF tools", "Works entirely in your browser"],
    limitations: "It routes you to a dedicated tool rather than converting exotic formats itself — every conversion then happens in the proper engine.",
  },
  {
    slug: "bulk-processor",
    title: "Bulk Image Processor",
    short: "Many images, one batch run",
    description:
      "Convert, compress or resize a whole folder of images in one pass — with per-file progress, retries and a single ZIP download.",
    category: "Image tools",
    formats: "JPG · PNG · WEBP ×N",
    accent: "#245BFF",
    chip: "×20 files",
    seoDescription: "Process batches of images at once — bulk convert, compress or resize with global settings, per-file overrides, individual progress and cancel/retry. Download results individually or as one ZIP. Everything runs locally in your browser.",
    highlights: ["Global format/quality/size settings with per-file overrides", "Target-file-size mode that searches quality per image", "One ZIP for every result, plus original-vs-final totals"],
    limitations: "Batch limits depend on your plan (Free 10 files per run). Very large batches are processed sequentially to keep memory stable on phones.",
  },
  {
    slug: "image-editor",
    title: "Image Editor",
    short: "Crop, rotate, resize & fix",
    description:
      "Crop, rotate, flip and resize images with a live pixel-accurate preview, undo history and standard social/web presets.",
    category: "Image tools",
    formats: "CROP · ROTATE · FLIP",
    accent: "#E8590C",
    chip: "1080 × 1080",
    seoDescription: "A focused browser image editor: crop with aspect-ratio presets, rotate and flip, set exact export dimensions, fill transparent areas, and preview the real processed pixels before downloading.",
    highlights: ["Crop, 90° rotation, horizontal/vertical flip", "Instagram, YouTube and web size presets built in", "Undo stack and reset; custom presets saved locally"],
    limitations: "Editing is dimension- and orientation-based (no brush tools or generative fill). Animated GIFs export as a still frame.",
  },
  {
    slug: "file-inspector",
    title: "File Inspector",
    short: "Metadata, hash & details",
    description:
      "See what any file really is — dimensions, structure, document metadata, EXIF and a SHA-256 fingerprint — without uploading it anywhere.",
    category: "All tools",
    formats: "ANY FILE",
    accent: "#0F766E",
    chip: "SHA-256",
    seoDescription: "Inspect images, PDFs, videos and archives locally: file name, type, size, dimensions, EXIF camera data, PDF metadata, video duration and a SHA-256 hash. Nothing leaves your device.",
    highlights: ["SHA-256 fingerprint computed in-browser", "EXIF camera, exposure and orientation details", "PDF page counts and video metadata included"],
    limitations: "Some metadata (such as GPS) is only shown when embedded in the file itself; encrypted or malformed files are reported as unreadable.",
  },
  {
    slug: "zip-creator",
    title: "ZIP Creator",
    short: "Files, neatly zipped",
    description:
      "Bundle any mix of files — or a whole folder, structure intact — into a single ZIP archive with honest compression progress.",
    category: "Archive tools",
    formats: "ANY → ZIP",
    accent: "#B45309",
    chip: ".zip",
    seoDescription: "Create ZIP archives in your browser from multiple files or an entire folder, preserving directory structure. Name the archive, watch real compression progress, and download — files never leave your device.",
    highlights: ["Folder upload with structure preserved", "Custom archive filename", "Per-file compression progress"],
    limitations: "Archives are capped at 512 MiB in the browser to keep memory safe on mobile devices.",
  },
  {
    slug: "zip-extractor",
    title: "ZIP Extractor",
    short: "Open and pull out files",
    description:
      "Browse a ZIP's contents, pick exactly what you need, and extract it safely — traversal, bombs and corrupt entries are refused up front.",
    category: "Archive tools",
    formats: "ZIP → FILES",
    accent: "#9333EA",
    chip: "UNZIP",
    seoDescription: "Open ZIP archives in your browser, see every entry with its size, and extract only the files you select. A safety audit runs first: path traversal, encrypted entries and zip bombs are blocked before anything is decompressed.",
    highlights: ["Full contents listing with sizes before extracting", "Per-file selection, or re-pack your selection as a new ZIP", "CRC verification on every extracted file"],
    limitations: "Encrypted archives and exotic compression methods are listed but cannot be extracted in the browser.",
  },
  {
    slug: "pdf-editor",
    title: "PDF Editor",
    short: "Pages, watermark, metadata",
    description:
      "Reorder, rotate, duplicate and delete pages, stamp watermarks and page numbers, and edit document metadata — all locally.",
    category: "PDF tools",
    formats: "PDF · PAGES",
    accent: "#BE123C",
    chip: "P. 1–9",
    seoDescription: "Edit PDF pages visually: reorder, rotate, duplicate, delete and extract pages; add text or logo watermarks with opacity and position controls; stamp page numbers; and edit title, author, subject and keywords metadata.",
    highlights: ["Page list with per-page size and rotation", "Watermark opacity, rotation and 9-point placement", "Metadata editor for title, author, subject and keywords"],
    limitations: "The browser PDF engine cannot add or remove passwords — encrypted PDFs are rejected with an explanation, never faked.",
  },
  {
    slug: "image-watermark",
    title: "Watermark Remover",
    short: "Mask marks on your images",
    description:
      "Hide watermarks on images you own with blur, solid masking, clean cropping or your own overlay — with a before/after preview.",
    category: "Image tools",
    formats: "BLUR · MASK · CROP",
    accent: "#0891B2",
    chip: "MASK",
    seoDescription: "Draw a rectangle over a watermark on your own image and hide it with blur, a solid mask, a band crop, or a replacement overlay. Traditional pixel operations only — with a before/after preview before export.",
    highlights: ["Drag-to-select regions with numeric fine-tuning", "Blur, solid, overlay, crop-to-region and band-excise modes", "Before/after comparison and JPG/PNG/WebP export"],
    limitations: "Masking hides a mark; it cannot reconstruct what was underneath. For images you own or are authorized to edit only — never use it on third-party marks or AI-provenance indicators.",
  },
  {
    slug: "video-watermark",
    title: "Video Watermark Remover",
    short: "Mask marks on your videos",
    description:
      "Draw a region over a watermark on your own video and hide it with blur, a solid mask or your own overlay — recorded entirely in your browser over a time window you choose.",
    category: "Video tools",
    formats: "MP4 · WEBM · MOV",
    accent: "#7C3AED",
    chip: "MASK ▶",
    seoDescription: "Hide watermarks on videos you own with a drag-to-select region, blur/solid/overlay masking and a chosen time window. Frames are drawn to canvas and recorded with MediaRecorder in your browser — the video is never uploaded.",
    highlights: ["Drag-to-select mask region with numeric fine-tuning", "Blur, solid-fill or replacement-overlay masking over a time window", "Audio carried through where the browser exposes a track; cancel any time"],
    limitations: "Masking hides pixels; it cannot reconstruct what was underneath, and only for videos you own or are authorized to edit — never third-party, platform or AI-provenance marks. Recording runs in real time (a 2-minute clip takes ~2 minutes), output codec depends on your browser, and long/4K clips need substantial memory.",
  },
  {
    slug: "pdf-ocr",
    title: "PDF & Image OCR",
    short: "Scanned pages to text",
    description:
      "Turn scanned PDFs and photos of pages into editable text with the classic Tesseract OCR engine — running locally in your browser, with per-page confidence.",
    category: "PDF tools",
    formats: "PDF · JPG · PNG → TXT",
    accent: "#0F766E",
    chip: "OCR",
    seoDescription: "Extract text from scanned PDFs and page images with Tesseract.js, the traditional non-AI OCR engine, running entirely in your browser. Pages with an embedded text layer are kept as-is; scanned pages are rasterized and recognized page by page.",
    highlights: ["Traditional Tesseract LSTM OCR — no AI service, no uploads", "Scanned-only mode keeps existing PDF text layers untouched", "Page-labelled .txt download with word count and average confidence"],
    limitations: "English only. First run downloads the OCR engine (~7 MB, CDN + same-origin language data) once; accuracy depends on scan quality, contrast and rotation, and handwriting or decorative fonts may not read well. PDFs are capped at 200 pages per run.",
  },
  {
    slug: "workflow-builder",
    title: "Workflow Builder",
    short: "Chain steps, run on batches",
    description:
      "Build a reusable image pipeline — rotate, crop, resize, compress, convert, rename — then run it over a whole batch with real per-step progress.",
    category: "Automation tools",
    formats: "IMAGES ×N · STEPS",
    accent: "#B45309",
    chip: "RUN ALL",
    seoDescription: "Chain FileFlow's browser image engines into a saved, executable workflow: rotate/flip, percentage crop, resize, convert, compress, target-size search and rename — applied to a batch with genuine step-by-step progress and a ZIP download.",
    highlights: ["Visual step list: add, remove, reorder, configure, validate", "Every step executes with the existing deterministic engines", "Save, rename, duplicate and reuse workflows on this device"],
    limitations: "Workflows process images (JPG/PNG/WEBP). Free plans save 2 workflows of up to 3 steps; paid plans are unlimited. Saved workflows live on this device — they aren't synced between devices.",
  },
];

export const toolBySlug = (slug: string) =>
  TOOLS.find((t) => t.slug === slug) ?? TOOLS.find((t) => t.slug === "file-converter") ?? TOOLS[0];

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
