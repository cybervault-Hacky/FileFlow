/**
 * Workflow executor — runs saved steps sequentially with the existing
 * browser image engines (editor, converter, compressor, resizer,
 * target-size search). Every step consumes the previous step's real
 * output Blob; nothing is simulated. Cancellation is checked between
 * steps via the caller's flag object.
 */
import { applyEditorOps, clampCrop } from "../image/editor";
import { convertImage } from "../image/image-converter";
import { compressImage } from "../image/image-compressor";
import { resizeImage } from "../image/image-resizer";
import { compressToTargetSize } from "../image/target-compress";
import { decodeImage } from "../image/image-loader";
import type { OutputFormat, ProcessedImage } from "../image/types";
import {
  applyRenameSteps,
  predictStepSize,
  type SavedWorkflow,
  type WorkflowStep,
} from "./workflow";

export interface WorkflowStepEvent {
  stepIndex: number;
  step: WorkflowStep;
  /** Predicted output dimensions for this step (also the requested size). */
  width: number;
  height: number;
}

export interface WorkflowExecution {
  result: ProcessedImage;
  /** False when a target-size step ended above its target (honest flag). */
  targetMet: boolean;
}

function formatOf(file: File): OutputFormat {
  if (file.type === "image/jpeg") return "jpeg";
  if (file.type === "image/webp") return "webp";
  return "png";
}

async function currentDimensions(file: File): Promise<{ width: number; height: number }> {
  const decoded = await decodeImage(file);
  try {
    return { width: decoded.width, height: decoded.height };
  } finally {
    decoded.close();
  }
}

function asFile(processed: ProcessedImage): File {
  return new File([processed.blob], processed.filename, { type: processed.blob.type });
}

export async function executeWorkflowOnFile(
  source: File,
  workflow: Pick<SavedWorkflow, "steps">,
  opts: {
    onStep?: (event: WorkflowStepEvent) => void;
    cancelled?: { current: boolean };
  } = {}
): Promise<WorkflowExecution> {
  let current: File = source;
  let last: ProcessedImage | null = null;
  let targetMet = true;

  for (let i = 0; i < workflow.steps.length; i++) {
    if (opts.cancelled?.current) {
      const err = new Error("Workflow run cancelled.");
      err.name = "AbortError";
      throw err;
    }
    const step = workflow.steps[i];
    const dims = await currentDimensions(current);
    const predicted = predictStepSize(step, dims.width, dims.height);
    opts.onStep?.({ stepIndex: i, step, width: predicted.width, height: predicted.height });

    let outRaw: Omit<ProcessedImage, "url"> & { url?: string };
    switch (step.type) {
      case "rotate-flip":
        outRaw = await applyEditorOps(current, {
          rotateSteps: step.rotateSteps,
          flipH: step.flipH,
          flipV: step.flipV,
          crop: null,
          outW: null,
          outH: null,
          background: null,
          format: formatOf(current),
          quality: 0.92,
        });
        break;
      case "crop": {
        const crop = clampCrop(
          {
            x: Math.round((dims.width * step.xPct) / 100),
            y: Math.round((dims.height * step.yPct) / 100),
            w: Math.max(1, Math.round((dims.width * step.wPct) / 100)),
            h: Math.max(1, Math.round((dims.height * step.hPct) / 100)),
          },
          dims.width,
          dims.height
        );
        outRaw = await applyEditorOps(current, {
          rotateSteps: 0,
          flipH: false,
          flipV: false,
          crop,
          outW: null,
          outH: null,
          background: null,
          format: formatOf(current),
          quality: 0.92,
        });
        break;
      }
      case "resize":
        outRaw = await resizeImage(current, {
          width: predicted.width,
          height: predicted.height,
          format: formatOf(current),
        });
        break;
      case "convert":
        outRaw = await convertImage(current, step.format, dims);
        break;
      case "compress":
        outRaw = await compressImage(current, {
          format: step.format,
          quality: Math.min(1, Math.max(0.05, step.quality / 100)),
          natural: dims,
        });
        break;
      case "target-compress": {
        const outcome = await compressToTargetSize(
          (quality) =>
            compressImage(current, { format: step.format, quality, natural: dims }),
          Math.floor(step.targetKB * 1024)
        );
        if (!outcome.achieved) targetMet = false;
        outRaw = outcome.result;
        break;
      }
      case "rename":
        // Filename-only step: pixels pass through untouched. Materialise
        // the current file so the pipeline always carries a real output.
        outRaw = last ?? {
          blob: current,
          url: URL.createObjectURL(current),
          mime: current.type,
          format: formatOf(current),
          extension: current.name.split(".").pop() ?? "png",
          width: dims.width,
          height: dims.height,
          size: current.size,
          filename: current.name,
        };
        break;
      default:
        throw new Error("That workflow step type isn’t supported by the executor.");
    }

    const out: ProcessedImage = outRaw.url ? (outRaw as ProcessedImage) : { ...outRaw, url: URL.createObjectURL(outRaw.blob) };
    const previous = last;
    last = out;
    current = asFile(out);
    // Release the superseded step's preview URL (the Blob itself is
    // carried forward inside `current`).
    if (previous && previous.url && previous.url !== out.url) {
      URL.revokeObjectURL(previous.url);
    }
  }

  if (!last) throw new Error("The workflow has no steps to run.");
  const finalName = applyRenameSteps(last.filename, workflow.steps);
  return { result: { ...last, filename: finalName }, targetMet };
}
