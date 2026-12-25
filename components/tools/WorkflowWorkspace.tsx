"use client";
/**
 * Visual workflow builder — an ordered chain of deterministic image
 * steps (rotate/flip, % crop, resize, convert, compress, target-size,
 * rename) executed over a batch with the existing browser engines.
 * Workflows can be saved/renamed/duplicated/deleted/reused; they are
 * stored on this device per account (localStorage), which the UI
 * states plainly. One credit quote covers a whole run.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowDown, ArrowUp, CheckCircle2, Copy, Download, Loader2, Package,
  Plus, Save, Trash2, Workflow, XCircle,
} from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import Magnetic from "../animations/Magnetic";
import { Field, Segmented, inputStyle } from "./controls";
import { ErrorBanner, ShareResultButton, SURFACE_CARD, TwoColumn, WorkspaceHeader } from "./WorkspaceShell";
import type { Tool } from "@/lib/tools";
import { formatBytes } from "@/lib/tools";
import type { OutputFormat, ProcessedImage } from "@/lib/image/types";
import { loadImageInfo, validateImageFile } from "@/lib/image/image-validation";
import { downloadBlob } from "@/lib/image/image-download";
import { createZip, ZipError } from "@/lib/archive/zip";
import {
  createWorkflowStep,
  loadWorkflows,
  newWorkflowId,
  predictWorkflowSize,
  saveWorkflowsList,
  stepLabel,
  validateSavedWorkflow,
  validateWorkflowSteps,
  workflowLimitsForTier,
  type SavedWorkflow,
  type WorkflowStep,
  type WorkflowStepType,
} from "@/lib/workflows/workflow";
import { executeWorkflowOnFile } from "@/lib/workflows/execute";
import { useCreditGate } from "@/components/credits/useCreditGate";
import { useRecordHistory } from "@/components/auth/useRecordHistory";
import { useAuth } from "@/components/auth/AuthProvider";
import { useMembership } from "@/components/membership/useMembership";

type ItemStatus = "queued" | "processing" | "done" | "failed" | "cancelled";

interface WorkflowItem {
  id: string;
  file: File;
  name: string;
  size: number;
  width: number;
  height: number;
  previewUrl: string;
  status: ItemStatus;
  result?: ProcessedImage;
  error?: string;
  currentStep?: string;
  targetMet?: boolean;
}

const BATCH_LIMITS: Record<string, number> = { free: 10, pro: 50, team: 100, developer: 100000 };
const FORMAT_LABEL: Record<OutputFormat, string> = { jpeg: "JPG", png: "PNG", webp: "WEBP" };
const STEP_TYPES: Array<{ type: WorkflowStepType; label: string }> = [
  { type: "rotate-flip", label: "Rotate / flip" },
  { type: "crop", label: "Crop %" },
  { type: "resize", label: "Resize" },
  { type: "convert", label: "Convert" },
  { type: "compress", label: "Compress" },
  { type: "target-compress", label: "Fit to size" },
  { type: "rename", label: "Rename" },
];

function defaultSteps(): WorkflowStep[] {
  const resize = createWorkflowStep("resize");
  if (resize.type === "resize") resize.width = 1200;
  const compress = createWorkflowStep("compress");
  return [resize, compress];
}

export default function WorkflowWorkspace({ tool }: { tool: Tool }) {
  const { user } = useAuth();
  const { tier, ready } = useMembership();
  const ownerKey = user?.id ?? "guest";
  const limits = workflowLimitsForTier(tier);
  const batchLimit = ready ? (BATCH_LIMITS[tier] ?? 10) : 10;

  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();

  const [items, setItems] = useState<WorkflowItem[]>([]);
  const [steps, setSteps] = useState<WorkflowStep[]>(() => defaultSteps());
  const [workflowName, setWorkflowName] = useState("My workflow");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [packageZip, setPackageZip] = useState(true);
  const [saved, setSaved] = useState<SavedWorkflow[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState<string | null>(null);
  const [progressUnits, setProgressUnits] = useState(0);

  const cancelFlag = useRef({ current: false });
  const runToken = useRef(0);
  const itemsRef = useRef<WorkflowItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    setSaved(loadWorkflows(ownerKey));
    setSelectedId(null);
  }, [ownerKey]);

  useEffect(() => {
    return () => {
      runToken.current += 1;
      cancelFlag.current.current = true;
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
        if (item.result) URL.revokeObjectURL(item.result.url);
      }
    };
  }, []);

  const validationErrors = useMemo(
    () => validateWorkflowSteps(steps, tier),
    [steps, tier]
  );
  const canEdit = !running;

  const clearResults = useCallback(() => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.result) URL.revokeObjectURL(item.result.url);
        return { ...item, result: undefined, error: undefined, currentStep: undefined, targetMet: undefined, status: "queued" as ItemStatus };
      })
    );
    setProgressUnits(0);
  }, []);

  const touchSteps = useCallback(
    (next: WorkflowStep[]) => {
      setSteps(next);
      setError(null);
      // Results are stale the moment the chain changes.
      setItems((prev) =>
        prev.map((item) => {
          if (item.result) URL.revokeObjectURL(item.result.url);
          return { ...item, result: undefined, error: undefined, currentStep: undefined, targetMet: undefined, status: "queued" as ItemStatus };
        })
      );
      setProgressUnits(0);
    },
    []
  );

  const updateStep = (id: string, patch: Partial<WorkflowStep>) => {
    touchSteps(steps.map((s) => (s.id === id ? ({ ...s, ...patch } as WorkflowStep) : s)));
  };

  const removeStep = (id: string) => touchSteps(steps.filter((s) => s.id !== id));

  const moveStep = (index: number, dir: -1 | 1) => {
    const next = [...steps];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    touchSteps(next);
  };

  const addStep = (type: WorkflowStepType) => {
    if (steps.length >= limits.maxSteps) {
      setError(
        tier === "free"
          ? `Free workflows allow up to ${limits.maxSteps} steps. Remove a step to add another — paid plans allow longer chains.`
          : `This workflow already has the maximum of ${limits.maxSteps} steps.`
      );
      return;
    }
    touchSteps([...steps, createWorkflowStep(type)]);
  };

  // ------------------------------------------------------------------ files

  const validate = useCallback(async (file: File) => {
    const r = await validateImageFile(file);
    return r.ok ? null : r.error;
  }, []);

  const onFiles = useCallback(
    async (picked: PickedFile[]) => {
      if (running) return;
      const token = ++runToken.current;
      const files = picked.filter((p) => p.file).map((p) => p.file as File);
      // Revoke previews/results for files that left the queue.
      const keepIds = new Set(picked.map((p) => p.id));
      setItems((prev) => {
        for (const item of prev) {
          if (!keepIds.has(item.id)) {
            URL.revokeObjectURL(item.previewUrl);
            if (item.result) URL.revokeObjectURL(item.result.url);
          }
        }
        return prev.filter((i) => keepIds.has(i.id));
      });
      const loaded: WorkflowItem[] = [];
      for (const file of files) {
        if (token !== runToken.current) return;
        try {
          const info = await loadImageInfo(file);
          if (token !== runToken.current) {
            URL.revokeObjectURL(info.previewUrl);
            return;
          }
          loaded.push({
            id: `${file.name}-${file.size}-${loaded.length}`,
            file,
            name: file.name,
            size: file.size,
            width: info.width,
            height: info.height,
            previewUrl: info.previewUrl,
            status: "queued",
          });
        } catch {
          setError(`“${file.name}” couldn’t be loaded as an image and was skipped.`);
        }
      }
      if (loaded.length > batchLimit) {
        setError(`Your plan allows up to ${batchLimit} files per run — keeping the first ${batchLimit}.`);
      }
      setItems(loaded.slice(0, batchLimit));
      setError((e) => e);
    },
    [batchLimit, running]
  );

  const setItem = (id: string, patch: Partial<WorkflowItem>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  };

  // ------------------------------------------------------------ persistence

  const persist = (next: SavedWorkflow[]) => {
    setSaved(next);
    saveWorkflowsList(ownerKey, next);
  };

  const saveWorkflow = () => {
    if (!ready) {
      setError("Still checking your plan — try saving again in a moment.");
      return;
    }
    const errors = validateWorkflowSteps(steps, tier);
    if (errors.length) {
      setError(errors[0]);
      return;
    }
    const candidate: SavedWorkflow = {
      id: selectedId ?? newWorkflowId(),
      name: workflowName.trim() || "Untitled workflow",
      steps: steps.map((s) => ({ ...s })),
      packageZip,
      updatedAt: new Date().toISOString(),
    };
    const validated = validateSavedWorkflow(candidate, tier);
    if (typeof validated === "string") {
      setError(validated);
      return;
    }
    const exists = saved.some((w) => w.id === validated.id);
    if (!exists && saved.length >= limits.maxSaved) {
      setError(
        tier === "free"
          ? `Free plans save up to ${limits.maxSaved} workflows. Delete one to save another — paid plans are unlimited.`
          : `You’ve reached the saved-workflow limit (${limits.maxSaved}).`
      );
      return;
    }
    const next = exists
      ? saved.map((w) => (w.id === validated.id ? validated : w))
      : [validated, ...saved];
    persist(next);
    setSelectedId(validated.id);
    setWorkflowName(validated.name);
    setError(null);
    setNotice(`“${validated.name}” saved on this device.`);
  };

  const loadWorkflow = (workflow: SavedWorkflow) => {
    if (running) return;
    touchSteps(workflow.steps.map((s) => ({ ...s })));
    setSelectedId(workflow.id);
    setWorkflowName(workflow.name);
    setPackageZip(workflow.packageZip);
    setNotice(`Loaded “${workflow.name}”.`);
  };

  const duplicateWorkflow = (workflow: SavedWorkflow) => {
    if (saved.length >= limits.maxSaved) {
      setError(`You can save up to ${limits.maxSaved} workflows on this plan — delete one before duplicating.`);
      return;
    }
    const copy: SavedWorkflow = {
      ...workflow,
      id: newWorkflowId(),
      name: `${workflow.name} copy`.slice(0, 80),
      steps: workflow.steps.map((s) => ({ ...s, id: newWorkflowId() })),
      updatedAt: new Date().toISOString(),
    };
    persist([copy, ...saved]);
    setNotice(`Duplicated as “${copy.name}”.`);
  };

  const deleteWorkflow = (id: string) => {
    if (!window.confirm("Delete this saved workflow from this device?")) return;
    persist(saved.filter((w) => w.id !== id));
    if (selectedId === id) {
      setSelectedId(null);
      setWorkflowName("My workflow");
    }
    setNotice("Saved workflow deleted.");
  };

  const newWorkflow = () => {
    if (running) return;
    touchSteps(defaultSteps());
    setSelectedId(null);
    setWorkflowName("My workflow");
    setPackageZip(true);
    setNotice(null);
  };

  // -------------------------------------------------------------------- run

  const totalUnits = Math.max(1, items.length * Math.max(1, steps.length));
  const doneItems = items.filter((i) => i.status === "done" && i.result);
  const totalOriginal = items.reduce((a, i) => a + i.size, 0);
  const totalFinal = doneItems.reduce((a, i) => a + (i.result?.size ?? 0), 0);
  const firstPredicted = items[0] ? predictWorkflowSize(steps, items[0].width, items[0].height) : null;

  const runAll = async () => {
    if (running || !items.length) return;
    if (!ready) {
      setError("Still checking your plan — try again in a moment.");
      return;
    }
    const errors = validateWorkflowSteps(steps, tier);
    if (errors.length) {
      setError(errors[0]);
      return;
    }
    if (packageZip && items.length === 1) {
      // A one-file ZIP is pointless; fall through with individual download.
    }
    const largest = items.reduce(
      (best, i) => (i.width * i.height > best.width * best.height ? i : best),
      items[0]
    );
    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: items.length,
      totalBytes: totalOriginal,
      imageWidth: largest.width,
      imageHeight: largest.height,
      outputCount: items.length + (packageZip && items.length > 1 ? 1 : 0),
    });
    if (creditSession === null) return;
    if ("error" in creditSession) {
      setError(creditSession.error);
      return;
    }

    const token = ++runToken.current;
    cancelFlag.current.current = false;
    setRunning(true);
    setError(null);
    setNotice(null);
    setProgressUnits(0);
    // Fresh results for this run.
    setItems((prev) =>
      prev.map((item) => {
        if (item.result) URL.revokeObjectURL(item.result.url);
        return { ...item, result: undefined, error: undefined, targetMet: undefined, currentStep: undefined, status: "queued" as ItemStatus };
      })
    );

    let succeeded = 0;
    let failed = 0;
    let cancelled = false;

    for (let fileIndex = 0; fileIndex < items.length; fileIndex++) {
      const item = items[fileIndex];
      if (cancelFlag.current.current || token !== runToken.current) {
        cancelled = true;
        setItem(item.id, { status: "cancelled", currentStep: undefined });
        continue;
      }
      setItem(item.id, { status: "processing", error: undefined });
      try {
        const execution = await executeWorkflowOnFile(item.file, { steps }, {
          cancelled: cancelFlag.current,
          onStep: (event) => {
            if (token !== runToken.current) return;
            setProgressUnits(fileIndex * steps.length + event.stepIndex);
            setItem(item.id, { currentStep: `Step ${event.stepIndex + 1}: ${stepLabel(event.step)}` });
          },
        });
        if (token !== runToken.current) {
          URL.revokeObjectURL(execution.result.url);
          continue;
        }
        setProgressUnits((fileIndex + 1) * steps.length);
        succeeded += 1;
        setItem(item.id, {
          status: "done",
          result: execution.result,
          targetMet: execution.targetMet,
          currentStep: undefined,
        });
        recordHistory({
          tool_type: tool.slug,
          original_filename: item.name,
          output_filename: execution.result.filename,
          input_format: item.file.type.split("/")[1] ?? null,
          output_format: execution.result.extension,
          file_size_before: item.size,
          file_size_after: execution.result.size,
        });
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          cancelled = true;
          setItem(item.id, { status: "cancelled", currentStep: undefined });
          continue;
        }
        failed += 1;
        setItem(item.id, {
          status: "failed",
          currentStep: undefined,
          error: err instanceof Error ? err.message : "This file failed — the rest of the batch kept going.",
        });
      }
    }

    setRunning(false);
    if (token !== runToken.current) {
      void creditSession.refund();
      return;
    }
    if (succeeded > 0) {
      void creditSession.settle();
      if (failed > 0) setError(`${succeeded} file(s) finished; ${failed} failed (see rows below).`);
      else if (cancelled) setNotice("Run cancelled — finished files above are yours to download; no further files were processed.");
    } else {
      void creditSession.refund();
      if (!cancelled) setError("No files completed — check the step settings and try again. No credits were charged.");
      else setNotice("Run cancelled before any file finished — no credits were charged.");
    }
  };

  const downloadWorkflowZip = async () => {
    const finished = items.filter((i) => i.status === "done" && i.result);
    if (!finished.length) return;
    setZipBusy("Packing ZIP…");
    setError(null);
    try {
      const entries = [];
      for (const item of finished) {
        const result = item.result as ProcessedImage;
        entries.push({ name: result.filename, data: new Uint8Array(await result.blob.arrayBuffer()) });
      }
      const bytes = createZip(entries, (p) => setZipBusy(`Packing ZIP… ${p.filesDone}/${p.totalFiles}`));
      downloadBlob(new Blob([new Uint8Array(bytes)], { type: "application/zip" }), "workflow-results.zip");
    } catch (err) {
      setError(err instanceof ZipError ? err.message : "Couldn’t pack the ZIP — try downloading files individually.");
    } finally {
      setZipBusy(null);
    }
  };

  // -------------------------------------------------------------- step editor

  const pctInput = (label: string, value: number, onChange: (v: number) => void) => (
    <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>
      {label}
      <input
        style={{ ...inputStyle, width: 86, padding: "9px 10px", fontSize: 13.5 }}
        value={Number.isFinite(value) ? Math.round(value) : ""}
        inputMode="numeric"
        aria-label={label}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        disabled={!canEdit}
      />
    </label>
  );

  const renderStepEditor = (step: WorkflowStep, index: number) => {
    const smallBtn: React.CSSProperties = {
      display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 10px", borderRadius: 999,
      border: "1px solid var(--line-2)", background: "var(--surface)", fontSize: 12, fontWeight: 650, cursor: "pointer",
    };
    return (
      <li key={step.id} style={{ border: "1px solid var(--line)", borderRadius: 16, padding: "14px 16px", background: "var(--bg)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="font-display" style={{ fontSize: 13, fontWeight: 750, color: "var(--muted)", width: 24 }}>{index + 1}.</span>
          <strong style={{ fontSize: 14 }}>{STEP_TYPES.find((t) => t.type === step.type)?.label}</strong>
          <span style={{ fontSize: 12.5, color: "var(--faint)" }}>{stepLabel(step)}</span>
          <span style={{ flex: 1 }} />
          <button type="button" style={smallBtn} disabled={!canEdit || index === 0} onClick={() => moveStep(index, -1)} aria-label={`Move step ${index + 1} up`}><ArrowUp size={12} /> Up</button>
          <button type="button" style={smallBtn} disabled={!canEdit || index === steps.length - 1} onClick={() => moveStep(index, 1)} aria-label={`Move step ${index + 1} down`}><ArrowDown size={12} /> Down</button>
          <button type="button" style={{ ...smallBtn, color: "#b42318" }} disabled={!canEdit} onClick={() => removeStep(step.id)} aria-label={`Remove step ${index + 1}`}><Trash2 size={12} /> Remove</button>
        </div>

        <div style={{ marginTop: 12 }}>
          {step.type === "rotate-flip" && (
            <div style={{ display: "grid", gap: 10 }}>
              <Segmented label="Rotation" options={["0°", "90°", "180°", "270°"]} value={`${step.rotateSteps * 90}°`} onChange={(v) => updateStep(step.id, { rotateSteps: (parseInt(v, 10) / 90) as 0 | 1 | 2 | 3 })} />
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, fontWeight: 600 }}><input type="checkbox" checked={step.flipH} disabled={!canEdit} onChange={(e) => updateStep(step.id, { flipH: e.target.checked })} /> Flip horizontal</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, fontWeight: 600 }}><input type="checkbox" checked={step.flipV} disabled={!canEdit} onChange={(e) => updateStep(step.id, { flipV: e.target.checked })} /> Flip vertical</label>
              </div>
            </div>
          )}
          {step.type === "crop" && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {pctInput("Left %", step.xPct, (v) => updateStep(step.id, { xPct: v }))}
              {pctInput("Top %", step.yPct, (v) => updateStep(step.id, { yPct: v }))}
              {pctInput("Width %", step.wPct, (v) => updateStep(step.id, { wPct: v }))}
              {pctInput("Height %", step.hPct, (v) => updateStep(step.id, { hPct: v }))}
            </div>
          )}
          {step.type === "resize" && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
              <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>
                Width px (blank = auto)
                <input style={{ ...inputStyle, width: 130, padding: "9px 10px", fontSize: 13.5 }} value={step.width ?? ""} inputMode="numeric" aria-label="Resize width" disabled={!canEdit} onChange={(e) => updateStep(step.id, { width: e.target.value.trim() === "" ? null : parseInt(e.target.value, 10) })} />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>
                Height px (blank = auto)
                <input style={{ ...inputStyle, width: 130, padding: "9px 10px", fontSize: 13.5 }} value={step.height ?? ""} inputMode="numeric" aria-label="Resize height" disabled={!canEdit} onChange={(e) => updateStep(step.id, { height: e.target.value.trim() === "" ? null : parseInt(e.target.value, 10) })} />
              </label>
            </div>
          )}
          {step.type === "convert" && (
            <Segmented label="Convert format" options={["JPG", "PNG", "WEBP"]} value={FORMAT_LABEL[step.format]} onChange={(v) => updateStep(step.id, { format: (v === "JPG" ? "jpeg" : v.toLowerCase()) as OutputFormat })} />
          )}
          {step.type === "compress" && (
            <div style={{ display: "grid", gap: 10 }}>
              <Segmented label="Compress format" options={["JPG", "PNG", "WEBP"]} value={FORMAT_LABEL[step.format]} onChange={(v) => updateStep(step.id, { format: (v === "JPG" ? "jpeg" : v.toLowerCase()) as OutputFormat })} />
              <label style={{ fontSize: 13, fontWeight: 650 }}>Quality — {Math.round(step.quality)}</label>
              <input type="range" min={5} max={100} value={step.quality} disabled={!canEdit} onChange={(e) => updateStep(step.id, { quality: Number(e.target.value) })} aria-label="Compression quality" style={{ width: "100%", accentColor: "var(--blue)" }} />
            </div>
          )}
          {step.type === "target-compress" && (
            <div style={{ display: "grid", gap: 10 }}>
              <Segmented label="Target format" options={["JPG", "WEBP"]} value={FORMAT_LABEL[step.format]} onChange={(v) => updateStep(step.id, { format: (v === "JPG" ? "jpeg" : "webp") as "jpeg" | "webp" })} />
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 600 }}>
                Fit each file under
                <input style={{ ...inputStyle, width: 110, padding: "9px 10px", fontSize: 13.5 }} value={step.targetKB} inputMode="numeric" aria-label="Target size KB" disabled={!canEdit} onChange={(e) => updateStep(step.id, { targetKB: parseFloat(e.target.value) })} />
                KB
              </label>
              <p style={{ fontSize: 12.5, color: "var(--muted)", margin: 0 }}>Searches quality per file; if the target is unreachable it keeps the smallest result and flags the row.</p>
            </div>
          )}
          {step.type === "rename" && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>
                Prefix
                <input style={{ ...inputStyle, width: 150, padding: "9px 10px", fontSize: 13.5 }} value={step.prefix} aria-label="Filename prefix" disabled={!canEdit} onChange={(e) => updateStep(step.id, { prefix: e.target.value })} />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 650, color: "var(--muted)" }}>
                Suffix
                <input style={{ ...inputStyle, width: 150, padding: "9px 10px", fontSize: 13.5 }} value={step.suffix} aria-label="Filename suffix" disabled={!canEdit} onChange={(e) => updateStep(step.id, { suffix: e.target.value })} />
              </label>
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      <WorkspaceHeader tool={tool} kicker={`Chain deterministic steps and run them over a batch — up to ${batchLimit} files per run on your plan`} />
      <ErrorBanner message={error} />
      {notice && (
        <p role="status" style={{ marginTop: 16, fontSize: 13.5, fontWeight: 600, color: "var(--ink-2)", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, padding: "11px 14px" }}>{notice}</p>
      )}

      <TwoColumn
        left={
          <motion.section initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} aria-label="Files and results" style={{ display: "grid", gap: 18 }}>
            <UploadZone multiple accept="image/*,.heic,.avif" hint="Images · processed in order, locally" onFiles={(f) => void onFiles(f)} disabled={running} validateFile={validate} />

            <div style={SURFACE_CARD}>
              <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 14 }}>
                Queue & results
              </p>
              {running && (
                <div role="status" aria-live="polite" style={{ marginBottom: 14 }}>
                  <div style={{ height: 8, borderRadius: 999, background: "var(--bg-soft)", overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${Math.min(100, (progressUnits / totalUnits) * 100)}%`, background: "var(--blue)", transition: "width .35s ease" }} />
                  </div>
                  <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "8px 0 0" }}>
                    Executing step-by-step in your browser — finished steps are real.
                  </p>
                </div>
              )}
              {items.length ? (
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
                  {items.map((item) => (
                    <li key={item.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--bg)", flexWrap: "wrap" }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.previewUrl} alt="" style={{ width: 46, height: 46, objectFit: "cover", borderRadius: 10, flexShrink: 0 }} />
                      <span style={{ flex: 1, minWidth: 150 }}>
                        <span style={{ display: "block", fontSize: 13.5, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</span>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>
                          {item.width}×{item.height} · {formatBytes(item.size)}
                          {item.status === "done" && item.result ? ` → ${formatBytes(item.result.size)}` : ""}
                          {item.targetMet === false ? " · target size not reachable at lowest quality" : ""}
                          {item.currentStep ? ` · ${item.currentStep}` : ""}
                        </span>
                        {item.status === "failed" && item.error ? (
                          <span style={{ display: "block", fontSize: 12, color: "#b3261e", marginTop: 2 }}>{item.error}</span>
                        ) : null}
                      </span>
                      {item.status === "processing" ? (
                        <Loader2 size={17} className="auth-spin" aria-hidden style={{ color: "var(--blue)", flex: "none" }} />
                      ) : item.status === "done" && item.result ? (
                        <>
                          <CheckCircle2 size={17} style={{ color: "#0b6e4c", flex: "none" }} aria-hidden />
                          <a href={item.result.url} download={item.result.filename} className="btn btn-dark" style={{ padding: "8px 14px", fontSize: 13 }}>
                            <Download size={14} /> {FORMAT_LABEL[item.result.format as OutputFormat] ?? "File"}
                          </a>
                        </>
                      ) : item.status === "failed" ? (
                        <XCircle size={17} style={{ color: "#b3261e", flex: "none" }} aria-hidden />
                      ) : (
                        <span style={{ fontSize: 12, color: "var(--faint)", fontWeight: 600 }}>{item.status === "cancelled" ? "Cancelled" : "Queued"}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p style={{ fontSize: 14, color: "var(--muted)", margin: 0, lineHeight: 1.6 }}>
                  No files queued yet. Add images on the left — the chain on the right runs over every one of them, in order.
                </p>
              )}

              {doneItems.length > 0 && (
                <div style={{ marginTop: 18, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  {packageZip && doneItems.length > 1 && (
                    <button type="button" onClick={() => void downloadWorkflowZip()} disabled={!!zipBusy || running} className="btn btn-blue" style={{ padding: "11px 18px", fontSize: 14 }}>
                      <Package size={16} aria-hidden /> {zipBusy ?? `Download all (${doneItems.length}) as ZIP`}
                    </button>
                  )}
                  <ShareResultButton originalBytes={totalOriginal} finalBytes={totalFinal} toolTitle="Workflow run" />
                  <span style={{ fontSize: 13, color: "var(--muted)" }}>
                    Total {formatBytes(totalOriginal)} → {formatBytes(totalFinal)}
                    {totalFinal < totalOriginal ? ` · saved ${formatBytes(totalOriginal - totalFinal)}` : ""}
                  </span>
                </div>
              )}
            </div>

            <div style={SURFACE_CARD} aria-label="Saved workflows">
              <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 6 }}>
                Saved on this device
              </p>
              <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 14px", lineHeight: 1.6 }}>
                {ready
                  ? tier === "free"
                    ? `Free plans save up to ${limits.maxSaved} workflows (${steps.length}/${limits.maxSteps} steps in this chain).`
                    : "Paid plans save unlimited workflows with unlimited steps."
                  : "Checking your plan…"}
                {" "}Saved workflows live in this browser per account — they don’t sync between devices.
              </p>
              {saved.length ? (
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
                  {saved.map((w) => (
                    <li key={w.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", border: "1px solid var(--line)", borderRadius: 14, padding: "10px 12px", background: w.id === selectedId ? "var(--blue-soft)" : "var(--bg)" }}>
                      <Workflow size={16} style={{ color: "var(--muted)", flexShrink: 0 }} aria-hidden />
                      <span style={{ flex: 1, minWidth: 140 }}>
                        <span style={{ display: "block", fontSize: 13.5, fontWeight: 650 }}>{w.name}</span>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>{w.steps.length} step{w.steps.length === 1 ? "" : "s"} · updated {new Date(w.updatedAt).toLocaleDateString()}</span>
                      </span>
                      <button type="button" className="btn btn-dark" style={{ padding: "7px 12px", fontSize: 12.5 }} disabled={running} onClick={() => loadWorkflow(w)}>Use</button>
                      <button type="button" className="btn btn-ghost" style={{ padding: "7px 12px", fontSize: 12.5 }} disabled={running} onClick={() => duplicateWorkflow(w)} aria-label={`Duplicate ${w.name}`}><Copy size={13} /> Duplicate</button>
                      <button type="button" className="btn btn-ghost" style={{ padding: "7px 12px", fontSize: 12.5, color: "#b42318" }} disabled={running} onClick={() => deleteWorkflow(w.id)} aria-label={`Delete ${w.name}`}><Trash2 size={13} /> Delete</button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p style={{ fontSize: 13.5, color: "var(--muted)", margin: 0 }}>No saved workflows yet — build a chain on the right and press “Save workflow”.</p>
              )}
            </div>
          </motion.section>
        }
        right={
          <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.12 }} style={SURFACE_CARD} aria-label="Workflow steps">
            <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Workflow steps</p>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 6px", lineHeight: 1.55 }}>
              Steps run in order on every file. Each step consumes the previous step’s real output.
              {firstPredicted && items[0] ? ` First file: ${items[0].width}×${items[0].height} → ${firstPredicted.width}×${firstPredicted.height}.` : ""}
            </p>

            <Field label="Workflow name">
              <input style={inputStyle} value={workflowName} disabled={!canEdit} onChange={(e) => setWorkflowName(e.target.value)} aria-label="Workflow name" maxLength={80} />
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
                <button type="button" className="btn btn-dark" style={{ padding: "9px 16px", fontSize: 13.5 }} disabled={!canEdit} onClick={saveWorkflow}>
                  <Save size={14} /> {selectedId ? "Save changes" : "Save workflow"}
                </button>
                <button type="button" className="btn btn-ghost" style={{ padding: "9px 16px", fontSize: 13.5 }} disabled={!canEdit} onClick={newWorkflow}>
                  <Plus size={14} /> New
                </button>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, fontWeight: 600 }}>
                  <input type="checkbox" checked={packageZip} disabled={!canEdit} onChange={(e) => { setPackageZip(e.target.checked); }} />
                  Offer results as one ZIP
                </label>
              </div>
            </Field>

            <Field label={`Steps (${steps.length}${tier === "free" ? ` of ${limits.maxSteps}` : ""})`} hint={validationErrors[0]}>
              {steps.length ? (
                <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
                  {steps.map((step, i) => renderStepEditor(step, i))}
                </ol>
              ) : (
                <p style={{ fontSize: 14, color: "var(--muted)", margin: 0 }}>No steps yet — add one below.</p>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
                {STEP_TYPES.map((t) => (
                  <button
                    key={t.type}
                    type="button"
                    disabled={!canEdit || steps.length >= limits.maxSteps}
                    onClick={() => addStep(t.type)}
                    style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "8px 12px", borderRadius: 999, border: "1px solid var(--line-2)", background: "var(--surface)", fontSize: 12.5, fontWeight: 650, cursor: "pointer", opacity: steps.length >= limits.maxSteps ? 0.5 : 1 }}
                  >
                    <Plus size={13} aria-hidden /> {t.label}
                  </button>
                ))}
              </div>
            </Field>

            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22, display: "grid", gap: 10 }}>
              {validationErrors.length > 0 && (
                <p role="alert" style={{ fontSize: 13, color: "#b3261e", margin: 0 }}>{validationErrors[0]}</p>
              )}
              {running ? (
                <button type="button" onClick={() => { cancelFlag.current.current = true; }} className="btn btn-ghost" style={{ width: "100%", padding: "15px 24px" }}>
                  Cancel remaining files
                </button>
              ) : (
                <Magnetic>
                  <button type="button" onClick={() => void runAll()} disabled={!items.length || validationErrors.length > 0} className="btn btn-blue" style={{ width: "100%", padding: "16px 24px" }}>
                    {items.length ? `Run workflow on ${items.length} file${items.length === 1 ? "" : "s"}` : "Add files to start"}
                  </button>
                </Magnetic>
              )}
              <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", margin: 0 }}>
                One credit quote covers the whole run; failed files don’t stop the batch.
              </p>
            </div>
          </motion.section>
        }
      />
      {creditGate.modal}
    </main>
  );
}
