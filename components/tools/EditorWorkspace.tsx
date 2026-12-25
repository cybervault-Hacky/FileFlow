"use client";
/** Advanced image editor: crop (drag + numeric + ratio presets), rotate,
 *  flip, resize with aspect lock, background fill, live processed-pixel
 *  preview, undo/reset, built-in social/web presets and user-saved custom
 *  presets. Export goes through the existing credit gate + history. */
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Download, FlipHorizontal2, FlipVertical2, Loader2, RotateCcw, RotateCw, Undo2 } from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import { Segmented, Field, inputStyle } from "./controls";
import { ErrorBanner, SURFACE_CARD, ShareResultButton, SizesSummary, WorkspaceHeader } from "./WorkspaceShell";
import type { Tool } from "@/lib/tools";
import type { ImageInfo, OutputFormat, ProcessedImage } from "@/lib/image/types";
import { loadImageInfo, validateImageFile } from "@/lib/image/image-validation";
import {
  DEFAULT_EDITOR_OPS,
  applyEditorOps,
  clampCrop,
  editedSize,
  editorOutputSize,
  nextRotation,
  type CropRect,
  type EditorOps,
} from "@/lib/image/editor";
import {
  BUILT_IN_PRESETS,
  loadCustomPresets,
  presetLimitForTier,
  saveCustomPresets,
  validateCustomPreset,
  type SizePreset,
} from "@/lib/presets";
import { downloadBlob } from "@/lib/image/image-download";
import { useRecordHistory } from "@/components/auth/useRecordHistory";
import { useCreditGate } from "@/components/credits/useCreditGate";
import { useMembership } from "@/components/membership/useMembership";

const RATIOS: Array<{ label: string; w: number; h: number } | { label: string; w: null; h: null }> = [
  { label: "Free", w: null, h: null },
  { label: "1:1", w: 1, h: 1 },
  { label: "4:3", w: 4, h: 3 },
  { label: "3:2", w: 3, h: 2 },
  { label: "16:9", w: 16, h: 9 },
  { label: "9:16", w: 9, h: 16 },
  { label: "3:4", w: 3, h: 4 },
];

function ratioCrop(imgW: number, imgH: number, rw: number, rh: number): CropRect {
  const scale = Math.min(imgW / rw, imgH / rh);
  const w = Math.max(1, Math.floor(rw * scale));
  const h = Math.max(1, Math.floor(rh * scale));
  return { x: Math.floor((imgW - w) / 2), y: Math.floor((imgH - h) / 2), w, h };
}

export default function EditorWorkspace({ tool }: { tool: Tool }) {
  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();
  const { tier, ready } = useMembership();
  const presetLimit = ready ? presetLimitForTier(tier) : 3;

  const [source, setSource] = useState<ImageInfo | null>(null);
  const [zoneKey, setZoneKey] = useState(0);
  const [ops, setOps] = useState<EditorOps>(DEFAULT_EDITOR_OPS);
  const [history, setHistory] = useState<EditorOps[]>([]);
  const [bgMode, setBgMode] = useState<"transparent" | "white" | "black" | "custom">("transparent");
  const [bgColor, setBgColor] = useState("#ffffff");
  const [lockRatio, setLockRatio] = useState(true);
  const [outWText, setOutWText] = useState("");
  const [outHTText, setOutHTText] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [result, setResult] = useState<ProcessedImage | null>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customPresets, setCustomPresets] = useState<SizePreset[]>([]);
  const [newPresetName, setNewPresetName] = useState("");
  const [activeRatio, setActiveRatio] = useState("Free");

  const cropBoxRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ mode: "move" | "resize" | "create"; startX: number; startY: number; orig: CropRect } | null>(null);
  const previewToken = useRef(0);
  const resultUrlRef = useRef<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setCustomPresets(loadCustomPresets());
    return () => {
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const updateOps = useCallback((patch: Partial<EditorOps>) => {
    setOps((prev) => {
      setHistory((h) => [...h.slice(-29), prev]);
      return { ...prev, ...patch };
    });
    setResult((r) => {
      if (r) {
        URL.revokeObjectURL(r.url);
        return null;
      }
      return r;
    });
  }, []);

  const undo = () => {
    setHistory((h) => {
      const last = h[h.length - 1];
      if (last) {
        setOps(last);
        syncSizeFields(last, source);
        return h.slice(0, -1);
      }
      return h;
    });
  };

  const syncSizeFields = (o: EditorOps, src: ImageInfo | null) => {
    setOutWText(o.outW ? String(o.outW) : "");
    setOutHTText(o.outH ? String(o.outH) : "");
    void src;
  };

  const resetAll = () => {
    if (source) URL.revokeObjectURL(source.previewUrl);
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    setSource(null);
    setOps(DEFAULT_EDITOR_OPS);
    setHistory([]);
    setResult(null);
    setPreviewUrl(null);
    setBgMode("transparent");
    setOutWText("");
    setOutHTText("");
    setActiveRatio("Free");
    setError(null);
    setZoneKey((k) => k + 1);
  };

  const onFiles = async (picked: PickedFile[]) => {
    const f = picked[picked.length - 1]?.file;
    if (!f) return;
    try {
      if (source) URL.revokeObjectURL(source.previewUrl);
      const info = await loadImageInfo(f);
      setSource(info);
      setOps({ ...DEFAULT_EDITOR_OPS, format: info.mime === "image/jpeg" ? "jpeg" : info.mime === "image/webp" ? "webp" : "png" });
      setHistory([]);
      setResult(null);
      setPreviewUrl(null);
      setOutWText("");
      setOutHTText("");
      setActiveRatio("Free");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That image could not be read.");
    }
  };

  const validate = useCallback(async (file: File) => {
    const r = await validateImageFile(file);
    return r.ok ? null : r.error;
  }, []);

  // Debounced real-pixel preview (capped at 900px on the long side).
  useEffect(() => {
    if (!source) return;
    const token = ++previewToken.current;
    setPreviewBusy(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const full = editorOutputSize(source.width, source.height, ops);
          const scale = Math.min(1, 900 / Math.max(full.w, full.h));
          const previewOps: EditorOps = {
            ...ops,
            outW: Math.max(1, Math.round(full.w * scale)),
            outH: Math.max(1, Math.round(full.h * scale)),
          };
          const out = await applyEditorOps(source.file, previewOps);
          if (token !== previewToken.current) {
            URL.revokeObjectURL(out.url);
            return;
          }
          if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
          previewUrlRef.current = out.url;
          setPreviewUrl(out.url);
        } catch {
          /* preview failures surface on export; keep last good preview */
        } finally {
          if (token === previewToken.current) setPreviewBusy(false);
        }
      })();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [ops, source]);

  const edited = source ? editedSize(source.width, source.height, ops) : null;
  const outSize = source ? editorOutputSize(source.width, source.height, ops) : null;

  const applyBg = (mode: typeof bgMode, color: string) => {
    setBgMode(mode);
    const background = mode === "transparent" ? null : mode === "white" ? "#ffffff" : mode === "black" ? "#000000" : color;
    updateOps({ background, format: ops.format === "jpeg" && mode === "transparent" ? "png" : ops.format });
    if (mode === "transparent" && ops.format === "jpeg") {
      setError("JPG has no transparency — switched the export format to PNG. Pick White/Black/custom background to export JPG with transparency filled.");
    }
  };

  const onSizeField = (which: "w" | "h", value: string) => {
    if (which === "w") setOutWText(value);
    else setOutHTText(value);
    const w = which === "w" ? Number(value) : Number(outWText);
    const h = which === "h" ? Number(value) : Number(outHTText);
    let patch: Partial<EditorOps> = {};
    const wOk = Number.isFinite(w) && w > 0;
    const hOk = Number.isFinite(h) && h > 0;
    if (lockRatio && edited && ((which === "w" && wOk) || (which === "h" && hOk))) {
      if (which === "w" && wOk) {
        const nh = Math.max(1, Math.round((w * edited.h) / edited.w));
        setOutHTText(String(nh));
        patch = { outW: Math.round(w), outH: nh };
      } else if (which === "h" && hOk) {
        const nw = Math.max(1, Math.round((h * edited.w) / edited.h));
        setOutWText(String(nw));
        patch = { outW: nw, outH: Math.round(h) };
      }
    } else {
      patch = { outW: wOk ? Math.round(w) : null, outH: hOk ? Math.round(h) : null };
    }
    updateOps(patch);
  };

  const applyPreset = (p: SizePreset) => {
    setOutWText(String(p.width));
    setOutHTText(String(p.height));
    updateOps({ outW: p.width, outH: p.height });
  };

  const saveCustom = () => {
    const v = validateCustomPreset({ name: newPresetName, width: outSize?.w, height: outSize?.h });
    if (typeof v === "string") {
      setError(v);
      return;
    }
    if (customPresets.length >= presetLimit) {
      setError(`Your plan allows ${presetLimit} custom presets. Delete one to save another${tier === "free" ? " — Pro removes the limit" : ""}.`);
      return;
    }
    const next = [...customPresets, v];
    setCustomPresets(next);
    saveCustomPresets(next);
    setNewPresetName("");
    setError(null);
  };

  const deleteCustom = (id: string) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresets(next);
    saveCustomPresets(next);
  };

  // ---- crop overlay interactions (source-image coordinates) ----
  const toImagePoint = (clientX: number, clientY: number) => {
    const el = cropBoxRef.current;
    if (!el || !source) return null;
    const rect = el.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * source.width,
      y: ((clientY - rect.top) / rect.height) * source.height,
    };
  };

  const onCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!source || exporting) return;
    const pt = toImagePoint(e.clientX, e.clientY);
    if (!pt) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const current = ops.crop ?? { x: 0, y: 0, w: source.width, h: source.height };
    const inRect = pt.x >= current.x && pt.x <= current.x + current.w && pt.y >= current.y && pt.y <= current.y + current.h;
    const nearCorner = Math.hypot(pt.x - (current.x + current.w), pt.y - (current.y + current.h)) < Math.max(source.width, source.height) * 0.045;
    dragRef.current = {
      mode: nearCorner ? "resize" : inRect ? "move" : "create",
      startX: pt.x,
      startY: pt.y,
      orig: current,
    };
    if (!inRect) {
      setActiveRatio("Free");
      updateOps({ crop: { x: Math.floor(pt.x), y: Math.floor(pt.y), w: 1, h: 1 } });
    }
  };

  const onCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !source) return;
    const pt = toImagePoint(e.clientX, e.clientY);
    if (!pt) return;
    const dx = pt.x - drag.startX;
    const dy = pt.y - drag.startY;
    let next: CropRect;
    if (drag.mode === "move") {
      next = { ...drag.orig, x: drag.orig.x + dx, y: drag.orig.y + dy };
    } else if (drag.mode === "resize") {
      next = { ...drag.orig, w: drag.orig.w + dx, h: drag.orig.h + dy };
    } else {
      next = {
        x: Math.min(drag.startX, pt.x),
        y: Math.min(drag.startY, pt.y),
        w: Math.abs(dx),
        h: Math.abs(dy),
      };
    }
    setOps((prev) => ({ ...prev, crop: clampCrop(next, source.width, source.height) }));
  };

  const onCropPointerUp = () => {
    if (dragRef.current) {
      setHistory((h) => [...h.slice(-29), ops]);
      dragRef.current = null;
    }
  };

  const cropForOverlay: CropRect | null = source ? (ops.crop ? clampCrop(ops.crop, source.width, source.height) : { x: 0, y: 0, w: source.width, h: source.height }) : null;

  const exportImage = async () => {
    if (!source || exporting || !outSize) return;
    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: 1,
      totalBytes: source.size,
      imageWidth: outSize.w,
      imageHeight: outSize.h,
      outputCount: 1,
    });
    if (creditSession === null) return;
    if ("error" in creditSession) {
      setError(creditSession.error);
      return;
    }
    setExporting(true);
    setError(null);
    try {
      const out = await applyEditorOps(source.file, ops);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = out.url;
      setResult(out);
      void creditSession.settle();
      recordHistory({
        tool_type: tool.slug,
        original_filename: source.file.name,
        output_filename: out.filename,
        input_format: source.mime.split("/")[1] ?? null,
        output_format: out.extension || out.format,
        file_size_before: source.size,
        file_size_after: out.size,
      });
    } catch (err) {
      void creditSession.refund();
      setError(err instanceof Error ? err.message : "Export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  const fmtOf = (f: OutputFormat) => (f === "jpeg" ? "JPG" : f.toUpperCase());

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {creditGate.modal}
      <WorkspaceHeader tool={tool} kicker="Crop · rotate · flip · resize — previewed with real pixels, processed locally" />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 22, marginTop: 36, alignItems: "start" }}>
        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.16, ease: [0.33, 1, 0.68, 1] }} style={{ display: "grid", gap: 18, minWidth: 0 }}>
          <div style={SURFACE_CARD}>
            <UploadZone key={zoneKey} accept="image/*,.heic,.avif,.svg" hint="Drop one image to edit — JPG, PNG, WebP and more." multiple={false} disabled={exporting} onFiles={(p) => void onFiles(p)} validateFile={validate} onError={setError} />
          </div>

          {source && cropForOverlay && (
            <div style={SURFACE_CARD}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <p style={{ fontSize: 13, fontWeight: 700, margin: 0 }}>
                  Source — {source.width} × {source.height}px
                </p>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>Drag on the image to crop · drag inside to move · corner to resize</span>
              </div>
              <div
                ref={cropBoxRef}
                role="application"
                aria-label="Crop area. Drag to draw a crop rectangle, drag inside it to move, drag the bottom-right corner to resize."
                onPointerDown={onCropPointerDown}
                onPointerMove={onCropPointerMove}
                onPointerUp={onCropPointerUp}
                style={{ position: "relative", marginTop: 14, borderRadius: 16, overflow: "hidden", border: "1px solid var(--line)", cursor: "crosshair", touchAction: "none", userSelect: "none" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={source.previewUrl} alt="Source image being edited" style={{ display: "block", width: "100%", height: "auto" }} draggable={false} />
                <div
                  aria-hidden
                  style={{
                    position: "absolute",
                    left: `${(cropForOverlay.x / source.width) * 100}%`,
                    top: `${(cropForOverlay.y / source.height) * 100}%`,
                    width: `${(cropForOverlay.w / source.width) * 100}%`,
                    height: `${(cropForOverlay.h / source.height) * 100}%`,
                    border: "2px solid var(--blue)",
                    boxShadow: "0 0 0 9999px rgba(17,19,24,.45)",
                    borderRadius: 2,
                    pointerEvents: "none",
                  }}
                >
                  <span style={{ position: "absolute", right: -5, bottom: -5, width: 14, height: 14, borderRadius: 4, background: "var(--blue)", border: "2px solid #fff" }} />
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
                <button type="button" className="btn btn-ghost" style={{ padding: "9px 15px", fontSize: 13.5 }} onClick={() => { updateOps({ rotateSteps: nextRotation(ops.rotateSteps, -1) }); }}>
                  <RotateCcw size={15} aria-hidden /> Rotate left
                </button>
                <button type="button" className="btn btn-ghost" style={{ padding: "9px 15px", fontSize: 13.5 }} onClick={() => updateOps({ rotateSteps: nextRotation(ops.rotateSteps, 1) })}>
                  <RotateCw size={15} aria-hidden /> Rotate right
                </button>
                <button type="button" aria-pressed={ops.flipH} className="btn btn-ghost" style={{ padding: "9px 15px", fontSize: 13.5, ...(ops.flipH ? { borderColor: "var(--ink)", background: "var(--bg-soft)" } : {}) }} onClick={() => updateOps({ flipH: !ops.flipH })}>
                  <FlipHorizontal2 size={15} aria-hidden /> Flip H
                </button>
                <button type="button" aria-pressed={ops.flipV} className="btn btn-ghost" style={{ padding: "9px 15px", fontSize: 13.5, ...(ops.flipV ? { borderColor: "var(--ink)", background: "var(--bg-soft)" } : {}) }} onClick={() => updateOps({ flipV: !ops.flipV })}>
                  <FlipVertical2 size={15} aria-hidden /> Flip V
                </button>
                <button type="button" className="btn btn-ghost" style={{ padding: "9px 15px", fontSize: 13.5 }} disabled={!history.length} onClick={undo}>
                  <Undo2 size={15} aria-hidden /> Undo
                </button>
                <button type="button" className="btn btn-ghost" style={{ padding: "9px 15px", fontSize: 13.5 }} onClick={resetAll}>
                  Reset all
                </button>
              </div>
            </div>
          )}

          {source && (
            <div style={SURFACE_CARD}>
              <p style={{ fontSize: 13, fontWeight: 700, margin: "0 0 12px", display: "flex", alignItems: "center", gap: 8 }}>
                Preview {previewBusy && <Loader2 size={14} className="auth-spin" aria-hidden style={{ color: "var(--blue)" }} />}
                <span style={{ fontWeight: 600, color: "var(--faint)", fontSize: 12 }}>real processed pixels, capped at 900px</span>
              </p>
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt="Processed preview" style={{ display: "block", width: "100%", height: "auto", borderRadius: 16, border: "1px solid var(--line)" }} />
              ) : (
                <p style={{ fontSize: 13.5, color: "var(--muted)", margin: 0 }}>Adjust the settings and your processed preview will appear here.</p>
              )}
              {result && (
                <div style={{ marginTop: 16, display: "grid", gap: 12 }}>
                  <SizesSummary original={source.size} final={result.size} />
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button type="button" className="btn btn-dark" style={{ padding: "11px 20px", fontSize: 14 }} onClick={() => downloadBlob(result.blob, result.filename, result.url)}>
                      <Download size={15} aria-hidden /> Download {result.filename}
                    </button>
                    <ShareResultButton originalBytes={source.size} finalBytes={result.size} toolTitle="Image editing" />
                  </div>
                </div>
              )}
            </div>
          )}
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.24, ease: [0.33, 1, 0.68, 1] }} style={SURFACE_CARD} aria-label="Editor settings">
          <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Editor settings</p>

          <Field label="Crop (source pixels)" hint="0,0 with the full size = no crop. Ratio presets centre the largest matching rectangle.">
            {source ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(72px,1fr))", gap: 8 }}>
                {(["x", "y", "w", "h"] as const).map((key) => (
                  <label key={key} style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>
                    {key}
                    <input
                      type="number"
                      min={0}
                      value={Math.round((ops.crop ?? { x: 0, y: 0, w: source.width, h: source.height })[key])}
                      onChange={(e) => {
                        const base = ops.crop ? clampCrop(ops.crop, source.width, source.height) : { x: 0, y: 0, w: source.width, h: source.height };
                        updateOps({ crop: clampCrop({ ...base, [key]: Number(e.target.value) || 0 }, source.width, source.height) });
                      }}
                      style={{ ...inputStyle, padding: "9px 10px" }}
                      aria-label={`Crop ${key}`}
                    />
                  </label>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 13.5, color: "var(--muted)", margin: 0 }}>Add an image first.</p>
            )}
            {source && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }} role="group" aria-label="Crop aspect ratio presets">
                {RATIOS.map((r) => (
                  <button
                    key={r.label}
                    type="button"
                    aria-pressed={activeRatio === r.label}
                    onClick={() => {
                      setActiveRatio(r.label);
                      if (r.w && r.h) updateOps({ crop: ratioCrop(source.width, source.height, r.w, r.h) });
                      else updateOps({ crop: null });
                    }}
                    style={{
                      padding: "7px 13px", borderRadius: 999, fontSize: 13, fontWeight: 650, cursor: "pointer",
                      border: `1px solid ${activeRatio === r.label ? "var(--ink)" : "var(--line-2)"}`,
                      background: activeRatio === r.label ? "var(--ink)" : "var(--surface)",
                      color: activeRatio === r.label ? "#fff" : "var(--ink-2)",
                    }}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            )}
          </Field>

          <Field label="Export size (px)" hint={lockRatio ? "Ratio-locked to your cropped/rotated result. Leave blank for the edited size." : "Blank fields keep the edited size for that axis."}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <input value={outWText} onChange={(e) => onSizeField("w", e.target.value)} inputMode="numeric" placeholder={edited ? String(edited.w) : "W"} aria-label="Export width in pixels" style={{ ...inputStyle, width: 110 }} />
              <span aria-hidden style={{ color: "var(--faint)" }}>×</span>
              <input value={outHTText} onChange={(e) => onSizeField("h", e.target.value)} inputMode="numeric" placeholder={edited ? String(edited.h) : "H"} aria-label="Export height in pixels" style={{ ...inputStyle, width: 110 }} />
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 600 }}>
                <input type="checkbox" checked={lockRatio} onChange={(e) => setLockRatio(e.target.checked)} /> Lock ratio
              </label>
            </div>
            {outSize && <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "8px 0 0" }}>Exports at <strong style={{ color: "var(--ink)" }}>{outSize.w} × {outSize.h}px</strong></p>}
          </Field>

          <Field label="Preset sizes" hint="Sets the exact export size for common destinations.">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {BUILT_IN_PRESETS.map((p) => (
                <button key={p.id} type="button" title={p.hint} onClick={() => applyPreset(p)} style={{ padding: "7px 12px", borderRadius: 999, fontSize: 12.5, fontWeight: 650, border: "1px solid var(--line-2)", background: "var(--surface)", color: "var(--ink-2)", cursor: "pointer" }}>
                  {p.name} · {p.width}×{p.height}
                </button>
              ))}
              {customPresets.map((p) => (
                <span key={p.id} style={{ display: "inline-flex", alignItems: "center", gap: 2, borderRadius: 999, border: "1px solid var(--blue)", background: "var(--blue-soft)", padding: "0 4px 0 12px" }}>
                  <button type="button" onClick={() => applyPreset(p)} style={{ padding: "7px 2px", fontSize: 12.5, fontWeight: 650, background: "none", border: "none", cursor: "pointer", color: "var(--ink-2)" }}>
                    {p.name} · {p.width}×{p.height}
                  </button>
                  <button type="button" aria-label={`Delete custom preset ${p.name}`} onClick={() => deleteCustom(p.id)} style={{ padding: "5px 7px", fontSize: 13, background: "none", border: "none", cursor: "pointer", color: "var(--muted)" }}>
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}>
              <input value={newPresetName} onChange={(e) => setNewPresetName(e.target.value)} placeholder="Name this size…" aria-label="Custom preset name" style={{ ...inputStyle, width: 180 }} />
              <button type="button" className="btn btn-ghost" style={{ padding: "10px 16px", fontSize: 13.5 }} disabled={!outSize || customPresets.length >= presetLimit} onClick={saveCustom}>
                Save current size as preset
              </button>
              <span style={{ fontSize: 12, color: "var(--faint)" }}>
                {customPresets.length}/{presetLimit} custom presets{tier === "free" && ready ? " (Pro: unlimited)" : ""}
              </span>
            </div>
          </Field>

          <Field label="Background fill" hint="Used under transparent areas (rotation corners, crop edges). JPG always needs a fill colour.">
            <Segmented label="Background fill" options={["Transparent", "White", "Black", "Custom"]} value={bgMode === "transparent" ? "Transparent" : bgMode === "white" ? "White" : bgMode === "black" ? "Black" : "Custom"} onChange={(v) => applyBg(v === "Transparent" ? "transparent" : v === "White" ? "white" : v === "Black" ? "black" : "custom", bgColor)} />
            {bgMode === "custom" && (
              <label style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, fontSize: 13.5, fontWeight: 600 }}>
                <input type="color" value={bgColor} onChange={(e) => { setBgColor(e.target.value); applyBg("custom", e.target.value); }} aria-label="Custom background colour" style={{ width: 44, height: 36, border: "1px solid var(--line-2)", borderRadius: 10, background: "none", padding: 2 }} />
                {bgColor}
              </label>
            )}
          </Field>

          <Field label={`Export format — ${fmtOf(ops.format)}`}>
            <Segmented label="Export format" options={["JPG", "PNG", "WEBP"]} value={fmtOf(ops.format)} onChange={(v) => updateOps({ format: v === "JPG" ? "jpeg" : v === "PNG" ? "png" : "webp" })} />
          </Field>

          {ops.format !== "png" && (
            <Field label={`Quality — ${Math.round(ops.quality * 100)}`} hint="Applies to JPG/WebP exports.">
              <input type="range" min={5} max={100} value={Math.round(ops.quality * 100)} onChange={(e) => updateOps({ quality: Number(e.target.value) / 100 })} aria-label="Export quality" style={{ width: "100%", accentColor: "var(--blue)" }} />
            </Field>
          )}

          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22, marginTop: 4 }}>
            <button type="button" onClick={() => void exportImage()} disabled={!source || exporting} className="btn btn-blue" style={{ width: "100%", padding: "16px 24px" }}>
              {exporting ? "Exporting…" : source ? `Export ${fmtOf(ops.format)}${outSize ? ` (${outSize.w} × ${outSize.h})` : ""}` : "Add an image to edit"}
            </button>
            <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", margin: "10px 0 0" }}>
              Animated images export as a still frame. Everything stays in your browser.
            </p>
          </div>
        </motion.section>
      </div>

      <ErrorBanner message={error} />
    </main>
  );
}
