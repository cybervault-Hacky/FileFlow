"use client";

import { useState, useRef, useCallback, type ChangeEvent, type PointerEvent } from "react";
import Link from "next/link";
import { Upload, Trash2, Lock, ZoomIn, ZoomOut, RotateCcw, Check, Loader2, AlertCircle, Palette } from "lucide-react";
import { COVER_PRESETS, coverPresetById } from "@/lib/community/covers";
import type { IdentityTier } from "@/lib/membership/tiers";

interface ProfileCoverEditorProps {
  tier: IdentityTier;
  currentCoverUrl: string | null;
  currentCoverPreset: string;
  onSaved: () => void;
}

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_COVER_BYTES = 8 * 1024 * 1024; // 8 MB

export default function ProfileCoverEditor({
  tier,
  currentCoverUrl,
  currentCoverPreset,
  onSaved,
}: ProfileCoverEditorProps) {
  const isFree = tier === "free";
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activePreset = coverPresetById(currentCoverPreset);

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const imageRef = useRef<HTMLImageElement | null>(null);

  // Feedback state
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [presetBusy, setPresetBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Handle Preset selection
  const handleSelectPreset = async (presetId: string) => {
    setErr(null);
    setMsg(null);
    if (presetId === currentCoverPreset && !currentCoverUrl) return;

    setPresetBusy(presetId);
    try {
      const res = await fetch("/api/profile/cover", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ presetId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update cover preset.");

      onSaved();
      setMsg("Cover gradient preset updated.");
    } catch (e: any) {
      setErr(e.message || "Failed to update cover preset.");
    } finally {
      setPresetBusy(null);
    }
  };

  // Handle file selection
  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setMsg(null);

    if (isFree) {
      setErr("Custom cover photo uploads are exclusive to Pro and Team members.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (!ALLOWED_MIME_TYPES.includes(file.type.toLowerCase())) {
      setErr("Please select a valid JPG, PNG, or WebP image.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > MAX_COVER_BYTES) {
      setErr(`File is ${(file.size / (1024 * 1024)).toFixed(1)} MB — maximum allowed is 8 MB.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const img = new Image();
      img.onload = () => {
        imageRef.current = img;
        setImageSrc(result);
        setZoom(1);
        setPan({ x: 0, y: 0 });
        setEditorOpen(true);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  // Pan controls
  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    panStartRef.current = { ...pan };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: panStartRef.current.x + dx,
      y: panStartRef.current.y + dy,
    });
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  // Generate cropped cover (1200x400, 3:1 banner)
  const generateCroppedBlob = useCallback(async (): Promise<Blob | null> => {
    const img = imageRef.current;
    if (!img) return null;

    const outW = 1200;
    const outH = 400;
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, outW, outH);

    const vpW = 360;
    const vpH = 120;
    const scale = outW / vpW;

    const baseScale = Math.max(vpW / img.naturalWidth, vpH / img.naturalHeight);
    const effectiveScale = baseScale * zoom * scale;

    const drawnWidth = img.naturalWidth * effectiveScale;
    const drawnHeight = img.naturalHeight * effectiveScale;

    const centerX = outW / 2 + pan.x * scale;
    const centerY = outH / 2 + pan.y * scale;

    ctx.drawImage(img, centerX - drawnWidth / 2, centerY - drawnHeight / 2, drawnWidth, drawnHeight);

    return new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), "image/webp", 0.9);
    });
  }, [pan, zoom]);

  // Upload cover
  const handleSaveCover = async () => {
    setUploading(true);
    setErr(null);
    setMsg(null);

    try {
      const blob = await generateCroppedBlob();
      if (!blob) throw new Error("Failed to process cover image.");

      const formData = new FormData();
      formData.append("file", blob, selectedFile ? `cover-${selectedFile.name}.webp` : "cover.webp");

      const res = await fetch("/api/profile/cover/upload", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to upload cover image.");

      onSaved();
      setMsg("Profile cover photo updated and active across FileFlow.");
      setEditorOpen(false);
      setSelectedFile(null);
      setImageSrc(null);
    } catch (e: any) {
      setErr(e.message || "Failed to save cover photo.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Remove custom cover photo
  const handleRemoveCover = async () => {
    if (!confirm("Are you sure you want to remove your custom cover photo and restore your preset gradient?")) {
      return;
    }

    setRemoving(true);
    setErr(null);
    setMsg(null);

    try {
      const res = await fetch("/api/profile/cover", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to remove cover.");

      onSaved();
      setMsg("Custom cover photo removed. Restored preset banner.");
    } catch (e: any) {
      setErr(e.message || "Failed to remove cover photo.");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div style={{ marginTop: 28, scrollMarginTop: 90 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <h3 style={{ fontSize: 14.5, fontWeight: 700, margin: 0 }}>Profile Cover / Banner</h3>
          <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(36, 91, 255, 0.08)", color: "var(--blue)" }}>
            CREATOR BANNER
          </span>
        </div>
      </div>

      <p style={{ fontSize: 13, color: "var(--muted)", margin: "6px 0 14px", lineHeight: 1.55 }}>
        Customize your profile header with sleek gradients or upload a high-resolution banner. Displayed on your public Creator Profile.
      </p>

      {/* Cover Preview Card */}
      <div
        style={{
          width: "100%",
          height: 120,
          borderRadius: 18,
          border: "1px solid var(--line, #e2e8f0)",
          background: currentCoverUrl ? `url("${currentCoverUrl}") center/cover no-repeat` : activePreset.gradient,
          position: "relative",
          overflow: "hidden",
          display: "flex",
          alignItems: "flex-end",
          padding: "12px 16px",
        }}
      >
        <div style={{ background: "rgba(15, 23, 42, 0.75)", backdropFilter: "blur(4px)", padding: "4px 10px", borderRadius: 999, fontSize: 11.5, fontWeight: 650, color: "#fff", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Palette size={12} />
          {currentCoverUrl ? "Custom Uploaded Cover" : activePreset.label}
        </div>
      </div>

      {/* Presets & Upload Controls */}
      <div style={{ marginTop: 14, display: "grid", gap: 12 }}>
        <div>
          <span style={{ fontSize: 12.5, fontWeight: 650, color: "var(--ink-2)" }}>Gradient Presets (Available to All)</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {COVER_PRESETS.map((preset) => {
              const active = currentCoverPreset === preset.id && !currentCoverUrl;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  disabled={presetBusy === preset.id}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 12,
                    border: `1.5px solid ${active ? "var(--blue, #245bff)" : "var(--line, #e2e8f0)"}`,
                    background: preset.gradient,
                    color: "#fff",
                    fontSize: 12,
                    fontWeight: 650,
                    cursor: "pointer",
                    textShadow: "0 1px 3px rgba(0,0,0,0.5)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  {active && <Check size={12} />}
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Upload (Pro Exclusive) */}
        <div style={{ marginTop: 6, padding: "14px 18px", borderRadius: 16, border: "1px solid var(--line, #e2e8f0)", background: "var(--surface-subtle, #f8fafc)", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>Custom Cover Photo</span>
              <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 999, background: isFree ? "#f1f5f9" : "linear-gradient(135deg, #245bff, #8e4ec6)", color: isFree ? "var(--muted)" : "#fff" }}>
                {isFree ? "PRO" : "PRO UNLOCKED"}
              </span>
            </div>
            <p style={{ fontSize: 12, color: "var(--muted)", margin: "2px 0 0" }}>
              {isFree ? "Custom cover image upload requires Pro membership." : "Upload a JPG, PNG, or WebP banner up to 8 MB."}
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              style={{ display: "none" }}
            />

            {isFree ? (
              <Link href="/app/checkout" className="btn btn-dark" style={{ padding: "7px 14px", fontSize: 12.5, fontWeight: 650, textDecoration: "none" }}>
                <Lock size={12} style={{ marginRight: 4 }} /> Upgrade to Pro
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn btn-dark"
                  style={{ padding: "8px 14px", fontSize: 12.5, fontWeight: 650, display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <Upload size={13} />
                  {currentCoverUrl ? "Replace Cover" : "Upload Cover"}
                </button>

                {currentCoverUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveCover}
                    disabled={removing}
                    className="btn btn-ghost"
                    style={{ padding: "8px 12px", fontSize: 12.5, fontWeight: 600, color: "#dc2626", display: "inline-flex", alignItems: "center", gap: 5 }}
                  >
                    {removing ? <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} /> : <Trash2 size={13} />}
                    Remove
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {msg && <p role="status" style={{ marginTop: 12, fontSize: 13, color: "#0b6e4c", fontWeight: 600 }}>{msg}</p>}
      {err && <p role="alert" style={{ marginTop: 12, fontSize: 13, color: "#b3261e", fontWeight: 600 }}>{err}</p>}

      {/* Interactive Cover Crop Modal */}
      {editorOpen && imageSrc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Crop profile cover"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(15, 23, 42, 0.75)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            style={{
              background: "var(--surface, #ffffff)",
              border: "1px solid var(--line, #e2e8f0)",
              borderRadius: 24,
              padding: 24,
              width: "min(480px, 100%)",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              display: "grid",
              gap: 16,
            }}
          >
            <div>
              <h4 style={{ fontSize: 17, fontWeight: 720, margin: "0 0 4px" }}>Crop Cover Banner</h4>
              <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>
                Drag to position. Output is exported as a crisp 1200×400 widescreen banner.
              </p>
            </div>

            {/* Viewport (360x120, 3:1) */}
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              style={{
                width: 360,
                height: 120,
                margin: "0 auto",
                borderRadius: 14,
                position: "relative",
                overflow: "hidden",
                background: "#0f172a",
                cursor: isDragging ? "grabbing" : "grab",
                touchAction: "none",
                userSelect: "none",
                border: "2px dashed var(--line, #e2e8f0)",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: "center center",
                  transition: isDragging ? "none" : "transform 0.05s ease-out",
                }}
              >
                <img
                  src={imageSrc}
                  alt="Cover to crop"
                  draggable={false}
                  style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", pointerEvents: "none" }}
                />
              </div>
            </div>

            {/* Zoom Slider */}
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, +(z - 0.1).toFixed(2)))}
                aria-label="Zoom out"
                style={{ width: 32, height: 32, borderRadius: 8, border: "1px solid var(--line)", background: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
              >
                <ZoomOut size={15} />
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(parseFloat(e.target.value))}
                style={{ flex: 1, accentColor: "var(--blue)" }}
              />
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, +(z + 0.1).toFixed(2)))}
                aria-label="Zoom in"
                style={{ width: 32, height: 32, borderRadius: 8, border: "1px solid var(--line)", background: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
              >
                <ZoomIn size={15} />
              </button>
              <button
                type="button"
                onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
                aria-label="Reset position"
                title="Reset position"
                style={{ width: 32, height: 32, borderRadius: 8, border: "1px solid var(--line)", background: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
              >
                <RotateCcw size={14} />
              </button>
            </div>

            {/* Modal Actions */}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => { setEditorOpen(false); setSelectedFile(null); setImageSrc(null); }}
                disabled={uploading}
                className="btn btn-ghost"
                style={{ padding: "9px 16px", fontSize: 13 }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCover}
                disabled={uploading}
                className="btn btn-dark"
                style={{ padding: "9px 18px", fontSize: 13, fontWeight: 650, display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                {uploading ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={14} />}
                {uploading ? "Saving Cover…" : "Save Cover Banner"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
