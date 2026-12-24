export function sanitizeStem(name: string): string {
  const base = name
    .replace(/\.[^.]+$/, "")
    .trim()
    .replace(/[^\w-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return base || "document";
}

export function buildMergedFilename(): string {
  return "merged-document.pdf";
}

/** source "Q3 report.pdf", pages [2..5,8] → "Q3-report-pages-2-5_8.pdf" */
export function buildExtractFilename(
  sourceName: string,
  ranges: [number, number][]
): string {
  const spec = ranges
    .map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`))
    .join("_")
    .slice(0, 48);
  return `${sanitizeStem(sourceName)}-pages-${spec}.pdf`;
}

export function buildPageFilename(sourceName: string, page: number): string {
  return `${sanitizeStem(sourceName)}-page-${page}.pdf`;
}

/** Trigger a real download from a Blob URL (caller owns revocation). */
export function downloadPdfBlob(url: string, filename: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
