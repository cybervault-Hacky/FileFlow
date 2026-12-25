"use client";
import { motion, AnimatePresence } from "framer-motion";
import { UploadCloud, X, FileImage, FileText, File, Check } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { formatBytes, fileKind } from "@/lib/tools";

export interface PickedFile {
  id: string;
  name: string;
  size: number;
  kind: string;
  /** The real File object (Phase 2). Optional for Phase 1 callers. */
  file?: File;
}

/** Reusable drag-and-drop upload zone (local state only — Phase 1).
 *  Supports drag-over visual state, keyboard file picker, file list with
 *  type/size, per-file removal, and an "added" confirmation state. */
export default function UploadZone({
  compact = false,
  accept,
  hint = "PNG, JPG, WEBP, PDF up to 50 MB",
  ctaLabel = "Browse files",
  multiple = true,
  onFiles,
  disabled = false,
  validateFile,
  onError,
}: {
  compact?: boolean;
  accept?: string;
  hint?: string;
  ctaLabel?: string;
  multiple?: boolean;
  onFiles?: (files: PickedFile[]) => void;
  /** Blocks picking/dropping/removal (used while processing). */
  disabled?: boolean;
  /** Async content validator; return an error string to reject the file. */
  validateFile?: (file: File) => Promise<string | null>;
  onError?: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [justAdded, setJustAdded] = useState<string | null>(null);

  const add = async (list: FileList | File[]) => {
    if (disabled) return;
    const incoming = Array.from(list);
    const accepted: File[] = [];
    for (const f of incoming) {
      if (validateFile) {
        const error = await validateFile(f);
        if (error) {
          onError?.(error);
          continue;
        }
      }
      accepted.push(f);
    }
    if (!accepted.length) return;
    const next = accepted.map((f) => ({
      id: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 7)}`,
      name: f.name,
      size: f.size,
      kind: fileKind(f.name),
      file: f,
    }));
    if (!next.length) return;
    const merged = multiple ? [...files, ...next] : next;
    setFiles(merged);
    onFiles?.(merged);
    setJustAdded(next[next.length - 1].name);
    window.setTimeout(() => setJustAdded(null), 2400);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    if (e.dataTransfer.files.length) add(e.dataTransfer.files);
  };

  const remove = (id: string) => {
    const remaining = files.filter((f) => f.id !== id);
    setFiles(remaining);
    onFiles?.(remaining);
  };

  return (
    <div>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        aria-label="Upload files — drag and drop, or activate to browse"
        onClick={() => { if (!disabled) inputRef.current?.click(); }}
        onKeyDown={(e) => {
          if (!disabled && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        style={{
          border: `1.5px dashed ${dragging ? "var(--blue)" : "var(--line-2)"}`,
          borderRadius: 20,
          background: dragging ? "var(--blue-soft)" : "var(--surface)",
          padding: compact ? "26px 22px" : "38px 26px",
          textAlign: "center",
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.55 : 1,
          transform: dragging ? "scale(1.012)" : "scale(1)",
          transition: "border-color .25s, background .25s, transform .25s var(--ease-out)",
        }}
      >
        <input
          ref={inputRef}
          type="file"
          multiple={multiple}
          accept={accept}
          hidden
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = "";
          }}
        />
        <motion.span
          animate={dragging ? { y: -4, scale: 1.08 } : { y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 320, damping: 20 }}
          style={{
            display: "inline-flex",
            width: 56,
            height: 56,
            borderRadius: 18,
            background: dragging ? "var(--blue)" : "var(--ink)",
            color: "#fff",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 14,
            transition: "background .25s",
          }}
        >
          {justAdded ? <Check size={26} /> : <UploadCloud size={26} />}
        </motion.span>
        <p style={{ fontSize: 16, fontWeight: 600 }}>
          {dragging ? "Drop to add your file" : justAdded ? "File added locally" : "Drag & drop your file here"}
        </p>
        <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 5 }}>
          or{" "}
          <span style={{ color: "var(--blue)", fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 3 }}>
            {ctaLabel}
          </span>{" "}
          · {hint}
        </p>
        {justAdded && (
          <p aria-live="polite" style={{ fontSize: 12.5, color: "var(--blue)", marginTop: 8, fontWeight: 600 }}>
            {justAdded} selected — processing stays on your device
          </p>
        )}
      </div>

      <AnimatePresence>
        {files.map((f) => (
          <motion.div
            key={f.id}
            initial={{ opacity: 0, y: 10, height: 0 }}
            animate={{ opacity: 1, y: 0, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.35, ease: [0.33, 1, 0.68, 1] }}
            style={{ overflow: "hidden" }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: "11px 14px",
                marginTop: 10,
              }}
            >
              <span
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 11,
                  background: "var(--bg-soft)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--blue)",
                  flexShrink: 0,
                }}
              >
                {f.kind === "PDF" ? <FileText size={18} /> : /\.(PNG|JPG|JPEG|WEBP|GIF|HEIC|AVIF)$/.test(f.name) ? <FileImage size={18} /> : <File size={18} />}
              </span>
              <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <span style={{ display: "block", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {f.name}
                </span>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  {f.kind} · {formatBytes(f.size)}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!disabled) remove(f.id);
                }}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 999,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--muted)",
                  border: "1px solid var(--line)",
                  background: "var(--surface)",
                  flexShrink: 0,
                }}
              >
                <X size={14} />
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
