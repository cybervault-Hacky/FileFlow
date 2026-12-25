/**
 * Workload-based credit pricing — the single, deterministic formula for
 * what a FileFlow operation costs a signed-in Free user. Pure + client-safe
 * (the UI can preview the same numbers the server recomputes).
 *
 * Model (documented in CREDITS.md):
 *   base                 8 credits for every operation
 *   extra input files    +4 each beyond the first          (cap +40)
 *   total input size     +2 per full 10 MiB beyond 10 MiB  (cap +20)
 *   image resolution     +2 per 4 MP beyond 4 MP           (cap +12)
 *   PDF pages            +2 per 10 pages beyond 10 pages   (cap +20)
 *   extra output files   +2 each beyond the first          (cap +20)
 *   total                capped at 120 credits
 *
 * Examples: one small image = 8 · 3 images ≈ 16+size · a 60-page PDF ≈ 18+.
 * Pro/Team entitlements are never priced here — they are unlimited and the
 * API short-circuits before this formula matters.
 */

export const CREDIT_PRICING = {
  baseCost: 8,
  extraFileCredits: 4,
  extraFileCap: 40,
  sizeStepBytes: 10 * 1024 * 1024,
  sizeStepCredits: 2,
  sizeCap: 20,
  megapixelFreeUpTo: 4,
  megapixelStepMp: 4,
  megapixelStepCredits: 2,
  megapixelCap: 12,
  pdfPagesFreeUpTo: 10,
  pdfPagesStep: 10,
  pdfPagesStepCredits: 2,
  pdfPagesCap: 20,
  extraOutputCredits: 2,
  extraOutputCap: 20,
  maxCost: 120,
  dailyGrant: 20,
  referralReward: 40,
} as const;

export interface WorkloadInput {
  toolType: string;
  fileCount: number;
  totalBytes: number;
  imageWidth?: number | null;
  imageHeight?: number | null;
  pdfPages?: number | null;
  outputCount?: number;
}

export interface CostLine {
  label: string;
  credits: number;
}

export interface CostEstimate {
  total: number;
  breakdown: CostLine[];
}

function clampInt(v: unknown, min: number, max: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : min;
  return Math.min(max, Math.max(min, n));
}

/** Sanitized workload (server trusts declared metadata within hard caps —
 *  file processing is browser-local, so declared sizes are bounded here
 *  rather than believed blindly; see CREDITS.md limitations). */
export function sanitizeWorkload(input: Partial<WorkloadInput>): Required<
  Pick<WorkloadInput, "fileCount" | "totalBytes" | "outputCount">
> & WorkloadInput {
  return {
    toolType: typeof input.toolType === "string" ? input.toolType.slice(0, 64) : "unknown",
    fileCount: clampInt(input.fileCount, 1, 200),
    totalBytes: clampInt(input.totalBytes, 0, 2 * 1024 * 1024 * 1024),
    imageWidth: input.imageWidth ? clampInt(input.imageWidth, 1, 100000) : null,
    imageHeight: input.imageHeight ? clampInt(input.imageHeight, 1, 100000) : null,
    pdfPages: input.pdfPages ? clampInt(input.pdfPages, 1, 100000) : null,
    outputCount: clampInt(input.outputCount ?? 1, 1, 1000),
  };
}

export function estimateCost(raw: Partial<WorkloadInput>): CostEstimate {
  const w = sanitizeWorkload(raw);
  const p = CREDIT_PRICING;
  const lines: CostLine[] = [{ label: "Base processing", credits: p.baseCost }];

  if (w.fileCount > 1) {
    const credits = Math.min(p.extraFileCap, (w.fileCount - 1) * p.extraFileCredits);
    lines.push({ label: `Extra input files (${w.fileCount - 1} more)`, credits });
  }

  const sizeSteps = Math.floor(w.totalBytes / p.sizeStepBytes);
  if (sizeSteps > 0) {
    const credits = Math.min(p.sizeCap, sizeSteps * p.sizeStepCredits);
    lines.push({
      label: `Large total size (${Math.floor(w.totalBytes / (1024 * 1024))} MB)`,
      credits,
    });
  }

  if (w.imageWidth && w.imageHeight) {
    const megapixels = (w.imageWidth * w.imageHeight) / 1_000_000;
    if (megapixels > p.megapixelFreeUpTo) {
      const credits = Math.min(
        p.megapixelCap,
        Math.ceil((megapixels - p.megapixelFreeUpTo) / p.megapixelStepMp) * p.megapixelStepCredits
      );
      lines.push({ label: `High image resolution (${megapixels.toFixed(1)} MP)`, credits });
    }
  }

  if (w.pdfPages && w.pdfPages > p.pdfPagesFreeUpTo) {
    const credits = Math.min(
      p.pdfPagesCap,
      Math.ceil((w.pdfPages - p.pdfPagesFreeUpTo) / p.pdfPagesStep) * p.pdfPagesStepCredits
    );
    lines.push({ label: `Many PDF pages (${w.pdfPages} pages)`, credits });
  }

  if (w.outputCount > 1) {
    const credits = Math.min(p.extraOutputCap, (w.outputCount - 1) * p.extraOutputCredits);
    lines.push({ label: `Extra output files (${w.outputCount - 1} more)`, credits });
  }

  const total = Math.min(p.maxCost, lines.reduce((s, l) => s + l.credits, 0));
  return { total, breakdown: lines };
}
