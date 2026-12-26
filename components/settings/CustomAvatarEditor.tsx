"use client";

import { useState, useRef, useEffect, useCallback, type ChangeEvent, type PointerEvent } from "react";
import Link from "next/link";
import { Upload, Trash2, Lock, ZoomIn, ZoomOut, RotateCcw, Check, Loader2, Image as ImageIcon, AlertCircle } from "lucide-react";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import type { IdentityTier } from "@/lib/membership/tiers";

interface CustomAvatarEditorProps {
  tier: IdentityTier;
  initials: string;
  currentAvatarId: string;
  currentAvatarUrl: string | null;
  onSaved: (avatarUrl: string | null) => void;
}

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export default function CustomAvatarEditor({
  tier,
  initials,
  currentAvatarId,
  currentAvatarUrl,
  onSaved,
}: CustomAvatarEditorProps) {
  const isFree = tier === "free";
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Editor state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [editorOpen, setEditorOpen] = useState(false);

  // Crop & pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Async feedback
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Canvas preview
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  // Handle file selection
  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setMsg(null);

    if (isFree) {
      setErr("Custom avatar uploads are exclusive to Pro and Team members.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (!ALLOWED_MIME_TYPES.includes(file.type.toLowerCase())) {
      setErr("Please select a valid JPG, PNG, or WebP image.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      setErr(`File is ${(file.size / (1024 * 1024)).toFixed(1)} MB — maximum allowed is 5 MB.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const img = new Image();
      img.onload = () => {
        setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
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

  // Dragging / panning handlers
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

  // Reset adjustments
  const handleResetCrop = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Render square crop to offscreen canvas and export blob
  const generateCroppedBlob = useCallback(async (): Promise<Blob | null> => {
    const img = imageRef.current;
    if (!img) return null;

    const outputSize = 512; // High-res square avatar
    const canvas = document.createElement("canvas");
    canvas.width = outputSize;
    canvas.height = outputSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outputSize, outputSize);

    // Coordinate mapping:
    // Viewport box is 260px wide.
    const viewportSize = 260;
    const scale = outputSize / viewportSize;

    // Fit image inside viewport initially:
    const baseScale = Math.max(viewportSize / img.naturalWidth, viewportSize / img.naturalHeight);
    const effectiveScale = baseScale * zoom * scale;

    const drawnWidth = img.naturalWidth * effectiveScale;
    const drawnHeight = img.naturalHeight * effectiveScale;

    const centerX = outputSize / 2 + pan.x * scale;
    const centerY = outputSize / 2 + pan.y * scale;

    const dx = centerX - drawnWidth / 2;
    const dy = centerY - drawnHeight / 2;

    ctx.drawImage(img, dx, dy, drawnWidth, drawnHeight);

    return new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/webp", 0.92);
    });
  }, [pan, zoom]);

  // Save custom avatar
  const handleSaveCrop = async () => {
    setUploading(true);
    setErr(null);
    setMsg(null);

    try {
      const blob = await generateCroppedBlob();
      if (!blob) throw new Error("Failed to process image crop.");

      const formData = new FormData();
      formData.append("file", blob, selectedFile ? `avatar-${selectedFile.name}.webp` : "avatar.webp");

      const res = await fetch("/api/profile/avatar/custom", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to upload custom avatar.");
      }

      onSaved(data.avatarUrl);
      setMsg("Custom profile photo uploaded and active across FileFlow.");
      setEditorOpen(false);
      setSelectedFile(null);
      setImageSrc(null);
    } catch (e: any) {
      setErr(e.message || "Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Remove custom avatar and restore default
  const handleRemoveAvatar = async () => {
    if (!confirm("Are you sure you want to remove your custom avatar and restore your default catalog avatar?")) {
      return;
    }

    setRemoving(true);
    setErr(null);
    setMsg(null);

    try {
      const res = await fetch("/api/profile/avatar/custom", {
        method: "DELETE",
        credentials: "same-origin",
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to remove custom avatar.");
      }

      onSaved(null);
      setMsg("Custom avatar removed. Restored default catalog avatar.");
    } catch (e: any) {
      setErr(e.message || "Failed to remove avatar.");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div id="avatar" style={{ marginTop: 28, scrollMarginTop: 90 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Custom Profile Photo</h3>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: "2px 8px",
              borderRadius: 999,
              background: isFree ? "var(--bg-soft, #f1f5f9)" : "linear-gradient(135deg, #245bff, #8e4ec6)",
              color: isFree ? "var(--muted, #64748b)" : "#fff",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            {isFree && <Lock size={10} />}
            PRO EXCLUSIVE
          </span>
        </div>
      </div>

      <p style={{ fontSize: 13, color: "var(--muted)", margin: "6px 0 16px", lineHeight: 1.55 }}>
        Upload a personalized photo for your profile. Your custom avatar appears across the Dashboard, Community posts, Creator profile, Friends list, and Chat.
      </p>

      {/* Free tier lock state */}
      {isFree ? (
        <div
          style={{
            padding: "16px 20px",
            borderRadius: 18,
            border: "1px solid var(--line, #e2e8f0)",
            background: "var(--surface-subtle, #f8fafc)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ position: "relative" }}>
              <MembershipAvatar tier="free" initials={initials} size={50} fontSize={16} avatarId={currentAvatarId} />
              <span
                style={{
                  position: "absolute",
                  bottom: -2,
                  right: -2,
                  width: 18,
                  height: 18,
                  borderRadius: 999,
                  background: "#0f172a",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Lock size={10} />
              </span>
            </div>
            <div>
              <p style={{ fontSize: 13.5, fontWeight: 700, margin: 0 }}>Custom avatar uploads require Pro</p>
              <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "3px 0 0" }}>
                Upgrade to Pro or Team to crop, zoom, and upload your own profile photo.
              </p>
            </div>
          </div>
          <Link
            href="/app/checkout"
            className="btn btn-dark"
            style={{ padding: "8px 16px", fontSize: 13, fontWeight: 650, textDecoration: "none" }}
          >
            Upgrade to Pro
          </Link>
        </div>
      ) : (
        /* Pro / Team / Developer customization card */
        <div
          style={{
            padding: "18px 22px",
            borderRadius: 20,
            border: "1px solid var(--line, #e2e8f0)",
            background: "var(--surface)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <MembershipAvatar
              tier={tier}
              initials={initials}
              size={56}
              fontSize={17}
              avatarId={currentAvatarId}
              avatarUrl={currentAvatarUrl}
            />
            <div>
              <p style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>
                {currentAvatarUrl ? "Active Custom Avatar" : "Catalog Avatar Active"}
              </p>
              <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "2px 0 0" }}>
                {currentAvatarUrl
                  ? "Your uploaded profile photo is displayed across FileFlow."
                  : "Upload a JPG, PNG, or WebP photo up to 5 MB."}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              style={{ display: "none" }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn btn-dark"
              style={{
                padding: "9px 16px",
                fontSize: 13,
                fontWeight: 650,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Upload size={14} />
              {currentAvatarUrl ? "Replace Photo" : "Upload Photo"}
            </button>

            {currentAvatarUrl && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                disabled={removing}
                className="btn btn-ghost"
                style={{
                  padding: "9px 14px",
                  fontSize: 13,
                  fontWeight: 600,
                  color: "#dc2626",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {removing ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Trash2 size={14} />}
                Remove
              </button>
            )}
          </div>
        </div>
      )}

      {/* Status Messages */}
      {msg && (
        <p
          role="status"
          style={{
            marginTop: 12,
            fontSize: 13,
            fontWeight: 600,
            color: "#065f46",
            background: "#ecfdf5",
            padding: "8px 14px",
            borderRadius: 10,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Check size={14} /> {msg}
        </p>
      )}

      {err && (
        <p
          role="alert"
          style={{
            marginTop: 12,
            fontSize: 13,
            fontWeight: 600,
            color: "#991b1b",
            background: "#fef2f2",
            padding: "8px 14px",
            borderRadius: 10,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <AlertCircle size={14} /> {err}
        </p>
      )}

      {/* Interactive Crop & Reposition Modal */}
      {editorOpen && imageSrc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Crop and reposition avatar"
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
              padding: "24px",
              width: "min(440px, 100%)",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              display: "grid",
              gap: 18,
            }}
          >
            <div>
              <h4 style={{ fontSize: 17, fontWeight: 720, margin: "0 0 4px" }}>Crop and Reposition Avatar</h4>
              <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>
                Drag to reposition. Use the slider to zoom. Your avatar will be saved as a high-resolution square.
              </p>
            </div>

            {/* Viewport container */}
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              style={{
                width: 260,
                height: 260,
                margin: "0 auto",
                borderRadius: 18,
                position: "relative",
                overflow: "hidden",
                background: "#0f172a",
                cursor: isDragging ? "grabbing" : "grab",
                touchAction: "none",
                userSelect: "none",
              }}
            >
              {/* Scaled and translated image */}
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
                  alt="Avatar to crop"
                  draggable={false}
                  style={{
                    maxWidth: "100%",
                    maxHeight: "100%",
                    objectFit: "contain",
                    pointerEvents: "none",
                  }}
                />
              </div>

              {/* Circle crop guide overlay */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  pointerEvents: "none",
                  boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.65)",
                  borderRadius: "50%",
                  border: "2px dashed rgba(255, 255, 255, 0.85)",
                }}
              />
            </div>

            {/* Zoom Controls */}
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>
                <span>Zoom</span>
                <span>{Math.round(zoom * 100)}%</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(1, +(z - 0.1).toFixed(2)))}
                  aria-label="Zoom out"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: "1px solid var(--line, #e2e8f0)",
                    background: "var(--bg, #f8fafc)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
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
                  style={{ flex: 1, accentColor: "var(--blue, #245bff)", cursor: "pointer" }}
                />

                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, +(z + 0.1).toFixed(2)))}
                  aria-label="Zoom in"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: "1px solid var(--line, #e2e8f0)",
                    background: "var(--bg, #f8fafc)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <ZoomIn size={15} />
                </button>

                <button
                  type="button"
                  onClick={handleResetCrop}
                  aria-label="Reset position and zoom"
                  title="Reset position"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: "1px solid var(--line, #e2e8f0)",
                    background: "var(--bg, #f8fafc)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <RotateCcw size={14} />
                </button>
              </div>
            </div>

            {/* Modal Actions */}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 6 }}>
              <button
                type="button"
                onClick={() => {
                  setEditorOpen(false);
                  setSelectedFile(null);
                  setImageSrc(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                disabled={uploading}
                className="btn btn-ghost"
                style={{ padding: "10px 16px", fontSize: 13.5 }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSaveCrop}
                disabled={uploading}
                className="btn btn-dark"
                style={{
                  padding: "10px 20px",
                  fontSize: 13.5,
                  fontWeight: 650,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                {uploading ? (
                  <>
                    <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} />
                    Saving Avatar…
                  </>
                ) : (
                  <>
                    <Check size={15} />
                    Save Custom Avatar
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
