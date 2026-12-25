/**
 * Visual workflow definitions: ordered, deterministic image-processing
 * steps executed entirely in the browser by the existing image engines.
 * Saved workflows are device-local (localStorage, keyed by account id or
 * guest) — the UI says so plainly instead of implying cloud sync.
 */
import type { IdentityTier } from "../membership/tiers";
import type { OutputFormat } from "../image/types";

export type WorkflowStepType =
  | "rotate-flip"
  | "crop"
  | "resize"
  | "convert"
  | "compress"
  | "target-compress"
  | "rename";

export interface RotateFlipStep {
  id: string;
  type: "rotate-flip";
  rotateSteps: 0 | 1 | 2 | 3;
  flipH: boolean;
  flipV: boolean;
}

export interface CropStep {
  id: string;
  type: "crop";
  /** Percentages of the current image (0–100). */
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export interface ResizeStep {
  id: string;
  type: "resize";
  /** Null = derive from the other dimension, preserving aspect ratio. */
  width: number | null;
  height: number | null;
}

export interface ConvertStep {
  id: string;
  type: "convert";
  format: OutputFormat;
}

export interface CompressStep {
  id: string;
  type: "compress";
  format: OutputFormat;
  /** 5–100 (UI scale); the executor converts to 0..1. */
  quality: number;
}

export interface TargetCompressStep {
  id: string;
  type: "target-compress";
  format: "jpeg" | "webp";
  targetKB: number;
}

export interface RenameStep {
  id: string;
  type: "rename";
  prefix: string;
  suffix: string;
}

export type WorkflowStep =
  | RotateFlipStep
  | CropStep
  | ResizeStep
  | ConvertStep
  | CompressStep
  | TargetCompressStep
  | RenameStep;

export interface SavedWorkflow {
  id: string;
  name: string;
  steps: WorkflowStep[];
  packageZip: boolean;
  updatedAt: string;
}

export interface WorkflowLimits {
  maxSaved: number;
  maxSteps: number;
}

/** Free: 2 saved workflows, up to 3 steps each. Paid tiers: unlimited. */
export const WORKFLOW_LIMITS: Record<IdentityTier, WorkflowLimits> = {
  free: { maxSaved: 2, maxSteps: 3 },
  pro: { maxSaved: 9999, maxSteps: 9999 },
  team: { maxSaved: 9999, maxSteps: 9999 },
  developer: { maxSaved: 9999, maxSteps: 9999 },
};

export function workflowLimitsForTier(tier: IdentityTier): WorkflowLimits {
  return WORKFLOW_LIMITS[tier] ?? WORKFLOW_LIMITS.free;
}

export function newWorkflowId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `wf-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

const FORMATS: OutputFormat[] = ["jpeg", "png", "webp"];

function isOutputFormat(v: unknown): v is OutputFormat {
  return typeof v === "string" && (FORMATS as string[]).includes(v);
}

function finiteNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function stepLabel(step: WorkflowStep): string {
  switch (step.type) {
    case "rotate-flip": {
      const bits = [
        step.rotateSteps ? `rotate ${step.rotateSteps * 90}°` : null,
        step.flipH ? "flip horizontal" : null,
        step.flipV ? "flip vertical" : null,
      ].filter(Boolean);
      return bits.length ? bits.join(" · ") : "No change";
    }
    case "crop":
      return `Crop ${Math.round(step.wPct)}% × ${Math.round(step.hPct)}%`;
    case "resize":
      return `Resize to ${step.width ?? "auto"} × ${step.height ?? "auto"}`;
    case "convert":
      return `Convert to ${step.format === "jpeg" ? "JPG" : step.format.toUpperCase()}`;
    case "compress":
      return `Compress (${step.format === "jpeg" ? "JPG" : step.format.toUpperCase()}, quality ${Math.round(step.quality)})`;
    case "target-compress":
      return `Fit under ${step.targetKB} KB (${step.format === "jpeg" ? "JPG" : "WEBP"})`;
    case "rename":
      return `Filename ${step.prefix ? `+ “${step.prefix}” ` : ""}${step.suffix ? `+ “${step.suffix}”` : ""}`.trim();
  }
}

/** Create a step with sane defaults (editor applies it immediately). */
export function createWorkflowStep(type: WorkflowStepType): WorkflowStep {
  const id = newWorkflowId();
  switch (type) {
    case "rotate-flip":
      return { id, type, rotateSteps: 1, flipH: false, flipV: false };
    case "crop":
      return { id, type, xPct: 0, yPct: 0, wPct: 100, hPct: 100 };
    case "resize":
      return { id, type, width: 800, height: null };
    case "convert":
      return { id, type, format: "jpeg" };
    case "compress":
      return { id, type, format: "jpeg", quality: 75 };
    case "target-compress":
      return { id, type, format: "jpeg", targetKB: 300 };
    case "rename":
      return { id, type, prefix: "", suffix: "workflow" };
  }
}

function validateStep(raw: unknown, index: number): string | null {
  const where = `Step ${index + 1}`;
  if (!raw || typeof raw !== "object") return `${where} is malformed.`;
  const s = raw as Record<string, unknown>;
  if (typeof s.id !== "string" || !s.id) return `${where} is missing its id.`;
  switch (s.type) {
    case "rotate-flip":
      if (![0, 1, 2, 3].includes(Number(s.rotateSteps))) return `${where}: rotation must be 0°, 90°, 180° or 270°.`;
      return null;
    case "crop": {
      const [x, y, w, h] = [s.xPct, s.yPct, s.wPct, s.hPct].map(finiteNumber);
      if ([x, y, w, h].some((v) => v === null)) return `${where}: crop percentages must be numbers.`;
      if (x! < 0 || y! < 0 || w! < 1 || h! < 1 || x! + w! > 100.01 || y! + h! > 100.01) {
        return `${where}: the crop must fit inside the image (x + width and y + height ≤ 100%).`;
      }
      return null;
    }
    case "resize": {
      const w = s.width === null ? null : finiteNumber(s.width);
      const h = s.height === null ? null : finiteNumber(s.height);
      if ((s.width !== null && w === null) || (s.height !== null && h === null)) return `${where}: resize dimensions must be numbers or blank.`;
      if (w === null && h === null) return `${where}: set at least one resize dimension.`;
      if ((w !== null && (w < 1 || w > 20000)) || (h !== null && (h < 1 || h > 20000))) return `${where}: dimensions must be between 1 and 20000 px.`;
      return null;
    }
    case "convert":
      return isOutputFormat(s.format) ? null : `${where}: choose JPG, PNG or WEBP.`;
    case "compress": {
      if (!isOutputFormat(s.format)) return `${where}: choose JPG, PNG or WEBP.`;
      const q = finiteNumber(s.quality);
      if (q === null || q < 5 || q > 100) return `${where}: quality must be between 5 and 100.`;
      return null;
    }
    case "target-compress": {
      if (s.format !== "jpeg" && s.format !== "webp") return `${where}: target-size search needs JPG or WEBP.`;
      const kb = finiteNumber(s.targetKB);
      if (kb === null || kb < 10 || kb > 25000) return `${where}: target size must be between 10 KB and 25 MB.`;
      return null;
    }
    case "rename": {
      const pre = typeof s.prefix === "string" ? s.prefix : null;
      const suf = typeof s.suffix === "string" ? s.suffix : null;
      if (pre === null || suf === null) return `${where}: prefix and suffix must be text.`;
      if (pre.length > 40 || suf.length > 40) return `${where}: prefix/suffix are limited to 40 characters.`;
      if (/[\\/:*?"<>|]/.test(pre) || /[\\/:*?"<>|]/.test(suf)) return `${where}: filename text can’t contain \\ / : * ? “ ” < > |.`;
      return null;
    }
    default:
      return `${where}: unknown step type “${String(s.type)}”.`;
  }
}

/** Full structural validation. Returns human-readable errors (empty = valid). */
export function validateWorkflowSteps(
  steps: unknown,
  tier: IdentityTier = "free"
): string[] {
  if (!Array.isArray(steps)) return ["A workflow needs at least one step."];
  if (!steps.length) return ["Add at least one step first."];
  const errors: string[] = [];
  steps.forEach((s, i) => {
    const err = validateStep(s, i);
    if (err) errors.push(err);
  });
  const limits = workflowLimitsForTier(tier);
  if (steps.length > limits.maxSteps) {
    errors.push(
      tier === "free"
        ? `Free workflows allow up to ${limits.maxSteps} steps. Remove a step or upgrade for longer chains.`
        : `Workflows are limited to ${limits.maxSteps} steps.`
    );
  }
  return errors;
}

export function validateSavedWorkflow(input: unknown, tier: IdentityTier = "free"): SavedWorkflow | string {
  if (!input || typeof input !== "object") return "That saved workflow is malformed.";
  const w = input as Record<string, unknown>;
  const name = typeof w.name === "string" ? w.name.trim() : "";
  if (!name || name.length > 80) return "Give the workflow a name (up to 80 characters).";
  const errors = validateWorkflowSteps(w.steps, tier);
  if (errors.length) return errors[0];
  return {
    id: typeof w.id === "string" && w.id ? w.id : newWorkflowId(),
    name,
    steps: w.steps as WorkflowStep[],
    packageZip: w.packageZip === true,
    updatedAt: typeof w.updatedAt === "string" && w.updatedAt ? w.updatedAt : new Date().toISOString(),
  };
}

/** Predicted dimensions after one step (pure geometry — no pixels touched). */
export function predictStepSize(
  step: WorkflowStep,
  width: number,
  height: number
): { width: number; height: number } {
  switch (step.type) {
    case "rotate-flip":
      return step.rotateSteps % 2 === 1 ? { width: height, height: width } : { width, height };
    case "crop":
      return {
        width: Math.max(1, Math.round((width * step.wPct) / 100)),
        height: Math.max(1, Math.round((height * step.hPct) / 100)),
      };
    case "resize": {
      if (step.width && step.height) return { width: Math.floor(step.width), height: Math.floor(step.height) };
      if (step.width) return { width: Math.floor(step.width), height: Math.max(1, Math.round((height * step.width) / width)) };
      if (step.height) return { width: Math.max(1, Math.round((width * step.height) / height)), height: Math.floor(step.height) };
      return { width, height };
    }
    default:
      return { width, height };
  }
}

export function predictWorkflowSize(
  steps: WorkflowStep[],
  width: number,
  height: number
): { width: number; height: number } {
  return steps.reduce(
    (size, step) => predictStepSize(step, size.width, size.height),
    { width, height }
  );
}

/** Apply rename steps to a filename (prefix before stem, suffix before extension). */
export function applyRenameSteps(filename: string, steps: WorkflowStep[]): string {
  let current = filename;
  for (const step of steps) {
    if (step.type !== "rename") continue;
    const dot = current.lastIndexOf(".");
    const stem = dot > 0 ? current.slice(0, dot) : current;
    const ext = dot > 0 ? current.slice(dot) : "";
    const prefix = step.prefix.trim();
    const suffix = step.suffix.trim();
    current = `${prefix ? `${prefix}-` : ""}${stem}${suffix ? `-${suffix}` : ""}${ext}`
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/--+/g, "-");
  }
  return current;
}

// ------------------------------------------------------------ local storage

function storageKey(ownerKey: string): string {
  return `ff:workflows:v1:${ownerKey || "guest"}`;
}

export function loadWorkflows(ownerKey: string): SavedWorkflow[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(ownerKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: SavedWorkflow[] = [];
    for (const item of parsed) {
      const validated = validateSavedWorkflow(item, "developer"); // tier check happens on save
      if (typeof validated !== "string") out.push(validated);
    }
    return out;
  } catch {
    return [];
  }
}

export function saveWorkflowsList(ownerKey: string, workflows: SavedWorkflow[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(ownerKey), JSON.stringify(workflows));
  } catch {
    /* storage full/blocked — the in-memory list still works this visit */
  }
}
