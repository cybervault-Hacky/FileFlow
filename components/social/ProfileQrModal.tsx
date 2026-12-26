"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Copy, Share2, Check, X, QrCode } from "lucide-react";
import { generateQrMatrix, drawQrToCanvas } from "@/lib/social/qr";

interface ProfileQrModalProps {
  username: string;
  displayName: string | null;
  onClose: () => void;
}

export default function ProfileQrModal({ username, displayName, onClose }: ProfileQrModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Canonical public profile URL
  const origin = typeof window !== "undefined" ? window.location.origin : "https://fileflow-vert.vercel.app";
  const profileUrl = `${origin}/app/community/profile/${username.toLowerCase()}`;

  useEffect(() => {
    if (!canvasRef.current) return;
    try {
      const matrix = generateQrMatrix(profileUrl);
      drawQrToCanvas(canvasRef.current, matrix, 320, "#111318", "#ffffff");
    } catch {
      /* fallback gracefully */
    }
  }, [profileUrl]);

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setShareFeedback("Could not copy URL to clipboard.");
    }
  };

  const downloadPng = () => {
    if (!canvasRef.current) return;
    try {
      const dataUrl = canvasRef.current.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `fileflow-creator-${username.toLowerCase()}-qr.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      setShareFeedback("Failed to download QR image.");
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `${displayName || username} on FileFlow`,
          text: `Check out ${displayName || username}’s creator profile and public workflows on FileFlow:`,
          url: profileUrl,
        });
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          void copyUrl();
        }
      }
    } else {
      void copyUrl();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share Creator Profile"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(10, 12, 16, 0.65)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "min(440px, 100%)",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: 22,
          padding: "24px 26px",
          boxShadow: "0 32px 70px rgba(0,0,0,0.28)",
          textAlign: "center",
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <QrCode size={18} style={{ color: "var(--blue)" }} />
            <h2 className="font-display" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
              Share Creator Profile
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
          >
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: "0 0 20px", fontSize: 13.5, color: "var(--muted)", lineHeight: 1.5 }}>
          Scan to visit <strong>@{username}</strong>’s verified public portfolio, workflows, and resources.
        </p>

        {/* QR Canvas Frame */}
        <div
          style={{
            display: "inline-block",
            padding: 14,
            background: "#ffffff",
            borderRadius: 18,
            boxShadow: "0 4px 16px rgba(0,0,0,0.08)",
            border: "1px solid var(--line)",
            marginBottom: 18,
          }}
        >
          <canvas
            ref={canvasRef}
            style={{
              display: "block",
              width: 220,
              height: 220,
              borderRadius: 8,
            }}
          />
        </div>

        {/* Canonical URL preview */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 12px",
            borderRadius: 12,
            background: "var(--bg-soft)",
            border: "1px solid var(--line)",
            marginBottom: 20,
          }}
        >
          <span
            style={{
              flex: 1,
              fontSize: 12.5,
              color: "var(--muted)",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              textAlign: "left",
            }}
          >
            {profileUrl}
          </span>
          <button
            type="button"
            onClick={copyUrl}
            style={{
              background: "none",
              border: "none",
              padding: 4,
              cursor: "pointer",
              color: copied ? "#059669" : "var(--ink-2)",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: 12,
              fontWeight: 650,
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>

        {/* Action Buttons */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <button
            type="button"
            onClick={downloadPng}
            className="btn btn-ghost"
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, fontSize: 13, padding: "10px 14px" }}
          >
            <Download size={15} /> Download PNG
          </button>
          <button
            type="button"
            onClick={handleNativeShare}
            className="btn btn-dark"
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, fontSize: 13, padding: "10px 14px" }}
          >
            <Share2 size={15} /> Share Profile
          </button>
        </div>

        {shareFeedback && (
          <p style={{ margin: "12px 0 0", fontSize: 12.5, color: "var(--muted)" }}>
            {shareFeedback}
          </p>
        )}
      </div>
    </div>
  );
}
