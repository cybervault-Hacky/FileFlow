"use client";
/** Image watermark utility for images the user owns or is authorized to
 *  edit. Drag-to-select regions, blur/solid/overlay masking, crop-to-region
 *  and full-band excise, before/after preview, JPG/PNG/WebP export.
 *
 *  Hard limits by design: this hides marks with traditional pixel ops —
 *  it cannot reconstruct what was underneath, uses no inpainting or
 *  generative fill, and the copy prohibits targeting third-party,
 *  platform-branding, or AI-provenance marks, or disguising content
 *  provenance. Exports are new renders without carried-over metadata. */
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Download, Loader2, ShieldAlert, Trash2 } from "lucide-react";
import UploadZone, { type PickedFile } from "../landing/UploadZone";
import { Segmented, Field, inputStyle } from "./controls";
import { ErrorBanner, SURFACE_CARD, ShareResultButton, SizesSummary, WorkspaceHeader } from "./WorkspaceShell";
import type { Tool } from "@/lib/tools";
import type { ImageInfo, OutputFormat, ProcessedImage } from "@/lib/image/types";
import { loadImageInfo, validateImageFile } from "@/lib/image/image-validation";
import {
  applyImageMask,
  bandExciseSize,
  clampMaskRect,
  type MaskMode,
  type MaskRect,
} from "@/lib/image/watermark-mask";
import { downloadBlob } from "@/lib/image/image-download";
import { useRecordHistory } from "@/components/auth/useRecordHistory";
import { useCreditGate } from "@/components/credits/useCreditGate";

const MODE_LABEL: Record<MaskMode, string> = {
  blur: "Blur",
  solid: "Solid mask",
  overlay: "Overlay image",
  "crop-keep": "Crop to region",
  "band-excise": "Excise band",
};

export default function WatermarkWorkspace({ tool }: { tool: Tool }) {
  const recordHistory = useRecordHistory();
  const creditGate = useCreditGate();

  const [source, setSource] = useState<ImageInfo | null>(null);
  const [rects, setRects] = useState<MaskRect[]>([]);
  const [selectedRect, setSelectedRect] = useState(0);
  const [mode, setMode] = useState<MaskMode>("blur");
  const [blurPx, setBlurPx] = useState(18);
  const [color, setColor] = useState("#ffffff");
  const [overlayFile, setOverlayFile] = useState<File | null>(null);
  const [format, setFormat] = useState<OutputFormat>("png");
  const [quality, setQuality] = useState(85);
  const [compare, setCompare] = useState<"after" | "before">("after");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [result, setResult] = useState<ProcessedImage | null>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoneKey, setZoneKey] = useState(0);
  const [fallbackNote, setFallbackNote] = useState(false);

  const boxRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ mode: "create" | "move" | "resize"; startX: number; startY: number; orig: MaskRect; index: number } | null>(null);
  const previewToken = useRef(0);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const validate = useCallback(async (file: File) => {
    const r = await validateImageFile(file);
    return r.ok ? null : r.error;
  }, []);

  const onFiles = async (picked: PickedFile[]) => {
    const f = picked[picked.length - 1]?.file;
    if (!f) return;
    try {
      if (source) URL.revokeObjectURL(source.previewUrl);
      const info = await loadImageInfo(f);
      setSource(info);
      setRects([]);
      setSelectedRect(0);
      setResult(null);
      setPreviewUrl(null);
      setError(null);
      setFallbackNote(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That image could not be read.");
    }
  };

  const resetAll = () => {
    if (source) URL.revokeObjectURL(source.previewUrl);
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    setSource(null);
    setRects([]);
    setResult(null);
    setPreviewUrl(null);
    setError(null);
    setZoneKey((k) => k + 1);
  };

  const clampedRects = source ? rects.map((r) => clampMaskRect(r, source.width, source.height)) : [];

  // Debounced genuine preview render (PNG, capped by processing at full size but
  // images here are single files; render is fast enough and always truthful).
  useEffect(() => {
    if (!source || !rects.length) {
      setPreviewUrl(null);
      return;
    }
    const token = ++previewToken.current;
    setPreviewBusy(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const effRects = (mode === "crop-keep" || mode === "band-excise") ? clampedRects.slice(0, 1) : clampedRects;
          const out = await applyImageMask(source.file, effRects, {
            mode,
            blurPx,
            color,
            overlayFile: mode === "overlay" ? overlayFile : null,
            format: "png",
            quality: 1,
          });
          if (token !== previewToken.current) {
            URL.revokeObjectURL(out.url);
            return;
          }
          if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
          previewUrlRef.current = out.url;
          setPreviewUrl(out.url);
          setFallbackNote(out.usedFallbackBlur);
        } catch {
          /* preview errors surface on export */
        } finally {
          if (token === previewToken.current) setPreviewBusy(false);
        }
      })();
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, rects, mode, blurPx, color, overlayFile]);

  // ---- region drawing interactions ----
  const toImagePoint = (clientX: number, clientY: number) => {
    const el = boxRef.current;
    if (!el || !source) return null;
    const rect = el.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * source.width,
      y: ((clientY - rect.top) / rect.height) * source.height,
    };
  };

  const hitTest = (pt: { x: number; y: number }): { index: number; zone: "move" | "resize" } | null => {
    if (!source) return null;
    const cornerTol = Math.max(source.width, source.height) * 0.04;
    for (let i = clampedRects.length - 1; i >= 0; i--) {
      const r = clampedRects[i];
      if (Math.hypot(pt.x - (r.x + r.w), pt.y - (r.y + r.h)) < cornerTol) return { index: i, zone: "resize" };
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) return { index: i, zone: "move" };
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!source || exporting) return;
    const pt = toImagePoint(e.clientX, e.clientY);
    if (!pt) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const hit = hitTest(pt);
    if (hit) {
      setSelectedRect(hit.index);
      dragRef.current = { mode: hit.zone, startX: pt.x, startY: pt.y, orig: clampedRects[hit.index], index: hit.index };
    } else {
      const rect: MaskRect = { x: Math.floor(pt.x), y: Math.floor(pt.y), w: 1, h: 1 };
      dragRef.current = { mode: "create", startX: pt.x, startY: pt.y, orig: rect, index: rects.length };
      setRects((prev) => [...prev, rect]);
      setSelectedRect(rects.length);
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !source) return;
    const pt = toImagePoint(e.clientX, e.clientY);
    if (!pt) return;
    const dx = pt.x - drag.startX;
    const dy = pt.y - drag.startY;
    let next: MaskRect;
    if (drag.mode === "move") next = { ...drag.orig, x: drag.orig.x + dx, y: drag.orig.y + dy };
    else if (drag.mode === "resize") next = { ...drag.orig, w: drag.orig.w + dx, h: drag.orig.h + dy };
    else next = { x: Math.min(drag.startX, pt.x), y: Math.min(drag.startY, pt.y), w: Math.abs(dx), h: Math.abs(dy) };
    const clamped = clampMaskRect(next, source.width, source.height);
    setRects((prev) => prev.map((r, i) => (i === drag.index ? clamped : r)));
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const setRectField = (key: keyof MaskRect, value: number) => {
    if (!source) return;
    setRects((prev) =>
      prev.map((r, i) => (i === selectedRect ? clampMaskRect({ ...r, [key]: Number.isFinite(value) ? value : 0 }, source.width, source.height) : r))
    );
  };

  const bandOk = source && clampedRects[0] ? bandExciseSize(source.width, source.height, clampedRects[0]) !== null : false;
  const singleOnly = mode === "crop-keep" || mode === "band-excise";
  const effectiveRects = singleOnly ? clampedRects.slice(0, 1) : clampedRects;

  const exportMasked = async () => {
    if (!source || exporting) return;
    if (!clampedRects.length) {
      setError("Select a region over the watermark first (drag on the image).");
      return;
    }
    if (mode === "overlay" && !overlayFile) {
      setError("Choose a replacement overlay image first — or switch to Blur or Solid mask.");
      return;
    }
    if (mode === "band-excise" && !bandOk) {
      setError("Band excise needs the region to span the full width or the full height of the image. Drag it edge-to-edge, or use Blur/Solid for a local mark.");
      return;
    }
    const outDims =
      mode === "crop-keep"
        ? { w: effectiveRects[0].w, h: effectiveRects[0].h }
        : mode === "band-excise" && source
          ? (bandExciseSize(source.width, source.height, effectiveRects[0]) ?? { w: source.width, h: source.height })
          : { w: source.width, h: source.height };

    const creditSession = await creditGate.ask({
      toolType: tool.slug,
      fileCount: 1,
      totalBytes: source.size,
      imageWidth: outDims.w,
      imageHeight: outDims.h,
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
      const out = await applyImageMask(source.file, effectiveRects, {
        mode,
        blurPx,
        color,
        overlayFile: mode === "overlay" ? overlayFile : null,
        format,
        quality: quality / 100,
      });
      setResult(out);
      setFallbackNote(out.usedFallbackBlur);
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

  const showBefore = compare === "before" || !previewUrl;

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {creditGate.modal}
      <WorkspaceHeader tool={tool} kicker="Hide marks on images you own — blur, mask, crop or overlay, processed locally" />

      <p style={{ display: "flex", gap: 9, alignItems: "flex-start", background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", borderRadius: 14, padding: "12px 15px", fontSize: 13.5, lineHeight: 1.6, marginTop: 22 }}>
        <ShieldAlert size={16} style={{ flex: "none", marginTop: 2 }} aria-hidden />
        <span>
          <strong>For your own images only.</strong> Masking hides a watermark — it cannot reconstruct the pixels underneath,
          and FileFlow never attempts to. Do not target third-party copyright or ownership marks, platform branding,
          AI-provenance indicators, or authenticity signals, and do not use this to disguise how content was made.
          Exports are fresh renders; embedded provenance metadata is not carried over.
        </span>
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 22, marginTop: 22, alignItems: "start" }}>
        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.16, ease: [0.33, 1, 0.68, 1] }} style={{ display: "grid", gap: 18, minWidth: 0 }}>
          <div style={SURFACE_CARD}>
            <UploadZone key={zoneKey} accept="image/*,.heic,.avif,.svg" hint="Drop one image whose watermark you own and want to hide." multiple={false} disabled={exporting} onFiles={(p) => void onFiles(p)} validateFile={validate} onError={setError} />
          </div>

          {source && (
            <div style={SURFACE_CARD}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <p style={{ fontSize: 13, fontWeight: 700, margin: 0 }}>
                  {source.width} × {source.height}px — drag to select the mark
                </p>
                <Segmented label="Before or after" options={["After", "Before"]} value={showBefore ? "Before" : "After"} onChange={(v) => setCompare(v === "Before" ? "before" : "after")} />
              </div>

              <div
                ref={boxRef}
                role="application"
                aria-label="Watermark region selector. Drag to draw a rectangle over the watermark; drag inside a rectangle to move it; drag its corner to resize."
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                style={{ position: "relative", marginTop: 14, borderRadius: 16, overflow: "hidden", border: "1px solid var(--line)", cursor: "crosshair", touchAction: "none", userSelect: "none", background: "#fff" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={showBefore || !previewUrl ? source.previewUrl : previewUrl} alt={showBefore ? "Original image" : "Masked preview"} style={{ display: "block", width: "100%", height: "auto" }} draggable={false} />
                {showBefore &&
                  clampedRects.map((r, i) => (
                    <div
                      key={i}
                      aria-hidden
                      style={{
                        position: "absolute",
                        left: `${(r.x / source.width) * 100}%`,
                        top: `${(r.y / source.height) * 100}%`,
                        width: `${(r.w / source.width) * 100}%`,
                        height: `${(r.h / source.height) * 100}%`,
                        border: `2px solid ${i === selectedRect ? "var(--blue)" : "#fff"}`,
                        boxShadow: i === selectedRect ? "0 0 0 1px rgba(36,91,255,.6)" : "0 0 0 1px rgba(17,19,24,.45)",
                        background: "rgba(36,91,255,.10)",
                        pointerEvents: "none",
                      }}
                    >
                      <span style={{ position: "absolute", right: -5, bottom: -5, width: 13, height: 13, borderRadius: 4, background: "var(--blue)", border: "2px solid #fff" }} />
                    </div>
                  ))}
                {previewBusy && (
                  <span style={{ position: "absolute", top: 10, right: 10, display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(17,19,24,.75)", color: "#fff", fontSize: 12, fontWeight: 650, padding: "6px 11px", borderRadius: 999 }}>
                    <Loader2 size={12} className="auth-spin" aria-hidden /> Rendering preview…
                  </span>
                )}
              </div>

              {rects.length > 0 && (
                <div style={{ marginTop: 14, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  {clampedRects.map((r, i) => (
                    <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 999, border: `1px solid ${i === selectedRect ? "var(--ink)" : "var(--line-2)"}`, background: i === selectedRect ? "var(--bg-soft)" : "var(--surface)", padding: "4px 6px 4px 12px", fontSize: 12.5, fontWeight: 650 }}>
                      <button type="button" onClick={() => setSelectedRect(i)} style={{ background: "none", border: "none", cursor: "pointer", font: "inherit", color: "inherit", padding: 0 }} aria-pressed={i === selectedRect}>
                        Region {i + 1} · {r.w}×{r.h}
                      </button>
                      <button type="button" aria-label={`Delete region ${i + 1}`} onClick={() => { setRects((prev) => prev.filter((_, x) => x !== i)); setSelectedRect(0); }} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)", padding: 2, display: "inline-flex" }}>
                        <Trash2 size={13} />
                      </button>
                    </span>
                  ))}
                  <button type="button" className="btn btn-ghost" style={{ padding: "8px 14px", fontSize: 13 }} onClick={resetAll}>
                    Start over
                  </button>
                </div>
              )}

              {result && (
                <div style={{ marginTop: 16, display: "grid", gap: 12 }}>
                  <SizesSummary original={source.size} final={result.size} />
                  {fallbackNote && (
                    <p style={{ fontSize: 12.5, color: "#92400e", margin: 0 }}>
                      Your browser doesn’t support canvas blur filters, so a softening (downscale) blur was applied instead — the mark is still hidden, just softer.
                    </p>
                  )}
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button type="button" className="btn btn-dark" style={{ padding: "11px 20px", fontSize: 14 }} onClick={() => downloadBlob(result.blob, result.filename, result.url)}>
                      <Download size={15} aria-hidden /> Download {result.filename}
                    </button>
                    <ShareResultButton originalBytes={source.size} finalBytes={result.size} toolTitle="Watermark masking" />
                  </div>
                </div>
              )}
            </div>
          )}
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.75, delay: 0.24, ease: [0.33, 1, 0.68, 1] }} style={SURFACE_CARD} aria-label="Mask settings">
          <p className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Mask settings</p>

          <Field label="Method" hint="Blur softens, Solid fills, Overlay covers with your image, Crop keeps only the region, Excise removes a full-width/height band and stitches the rest.">
            <Segmented label="Mask method" options={["Blur", "Solid mask", "Overlay image", "Crop to region", "Excise band"]} value={MODE_LABEL[mode]} onChange={(v) => setMode((Object.keys(MODE_LABEL) as MaskMode[]).find((k) => MODE_LABEL[k] === v) ?? "blur")} />
          </Field>

          {mode === "blur" && (
            <Field label={`Blur intensity — ${blurPx}px`} hint="Raises the softening radius. The preview updates with every change.">
              <input type="range" min={2} max={80} value={blurPx} onChange={(e) => setBlurPx(Number(e.target.value))} aria-label="Blur intensity" style={{ width: "100%", accentColor: "var(--blue)" }} />
            </Field>
          )}
          {mode === "solid" && (
            <Field label="Fill colour">
              <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5, fontWeight: 600 }}>
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Solid mask colour" style={{ width: 44, height: 36, border: "1px solid var(--line-2)", borderRadius: 10, background: "none", padding: 2 }} />
                {color}
              </label>
            </Field>
          )}
          {mode === "overlay" && (
            <Field label="Replacement image" hint="Stretched to fill the selected region(s).">
              <input type="file" accept="image/*" aria-label="Replacement overlay image" onChange={(e) => setOverlayFile(e.target.files?.[0] ?? null)} style={{ fontSize: 13.5 }} />
              {overlayFile && <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "6px 0 0" }}>{overlayFile.name}</p>}
            </Field>
          )}
          {mode === "band-excise" && source && (
            <p style={{ fontSize: 13, color: bandOk ? "#0b6e4c" : "#92400e", margin: "0 0 6px", lineHeight: 1.6 }}>
              {bandOk
                ? "Region spans the full width/height — excise will remove that band and stitch the remainder together."
                : "This region doesn’t span the full width or height yet. Drag it edge-to-edge, or use Blur/Solid mask for a local mark."}
            </p>
          )}

          {source && rects.length > 0 && (
            <Field label={`Region ${selectedRect + 1} (pixels)`} hint="Fine-tune the selected rectangle numerically; dragging updates these too.">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(72px,1fr))", gap: 8 }}>
                {(["x", "y", "w", "h"] as const).map((key) => (
                  <label key={key} style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>
                    {key}
                    <input type="number" min={0} value={Math.round(clampedRects[selectedRect]?.[key] ?? 0)} onChange={(e) => setRectField(key, Number(e.target.value))} style={{ ...inputStyle, padding: "9px 10px" }} aria-label={`Region ${key}`} />
                  </label>
                ))}
              </div>
            </Field>
          )}

          <Field label={`Export format — ${format === "jpeg" ? "JPG" : format.toUpperCase()}`}>
            <Segmented label="Mask export format" options={["JPG", "PNG", "WEBP"]} value={format === "jpeg" ? "JPG" : format.toUpperCase()} onChange={(v) => setFormat(v === "JPG" ? "jpeg" : v === "PNG" ? "png" : "webp")} />
          </Field>

          {format !== "png" && (
            <Field label={`Quality — ${quality}`}>
              <input type="range" min={5} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} aria-label="Export quality" style={{ width: "100%", accentColor: "var(--blue)" }} />
            </Field>
          )}

          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22, marginTop: 4 }}>
            <button type="button" onClick={() => void exportMasked()} disabled={!source || exporting || !rects.length} className="btn btn-blue" style={{ width: "100%", padding: "16px 24px" }}>
              {exporting ? "Exporting…" : source ? `Export masked image (${rects.length} region${rects.length === 1 ? "" : "s"})` : "Add an image first"}
            </button>
            <p style={{ fontSize: 12.5, color: "var(--faint)", textAlign: "center", margin: "10px 0 0", lineHeight: 1.6 }}>
              Traditional pixel masking only — no AI inpainting, no reconstruction. The original underneath is gone from the export.
            </p>
          </div>
        </motion.section>
      </div>

      <ErrorBanner message={error} />
    </main>
  );
}
