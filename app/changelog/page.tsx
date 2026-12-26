import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Calendar, CheckCircle2, Sparkles, Zap } from "lucide-react";
import Logo from "@/components/layout/Logo";

export const metadata: Metadata = {
  title: "Changelog — What’s New in FileFlow",
  description:
    "Explore genuine product updates, new productivity tools, and platform enhancements across FileFlow releases. Strictly private, browser-native file processing.",
  alternates: { canonical: "/changelog" },
};

interface Release {
  version: string;
  title: string;
  date: string;
  badge: "Latest" | "Major" | "Enhancement";
  summary: string;
  features: string[];
}

const RELEASES: Release[] = [
  {
    version: "v2.2.0",
    title: "Phase D Baseline Stabilization & Dashboard Overview Redesign",
    date: "December 2026",
    badge: "Latest",
    summary:
      "A comprehensive platform audit and polish release. Elevates the signed-in Overview into a high-performance SaaS dashboard with real-time notification sync, usage metric ribbon, community workflow showcase, seamless community post attachments, and PWA support.",
    features: [
      "Dashboard Overview: Replaced disconnected placeholder bell with live server-backed NotificationsBell connected to /api/notifications.",
      "SaaS Metric Ribbon: Real-time tracking of daily operations, credit balance, membership status, and processed file history.",
      "Community Publishing: Added instant file staging in Composer so creators can attach images and documents immediately upon writing.",
      "Creator Profiles: Case-insensitive username resolution ensuring profile links resolve consistently.",
      "Developer Verification Alerts: Direct developer email fallback guaranteeing timely alerts for new Verified Creator applications.",
      "Universal File Router: Cleaned up file-converter workspace by removing simulated delays and providing instant routing to working browser tools.",
      "PWA Support: Added web app manifest (manifest.json) enabling installable standalone mobile experience.",
    ],
  },
  {
    version: "v2.1.0",
    title: "Phase C: Creator Community & Verified Creator Program",
    date: "December 2026",
    badge: "Major",
    summary:
      "Introduced the FileFlow Creator Ecosystem, allowing users to discover and publish deterministic workflows, follow peers, collect resources, and apply for Verified Creator credentials with non-AI advisory trust analysis.",
    features: [
      "Community Feeds: Explore trending workflows, resources, and showcase posts across 7 structured categories.",
      "Creator Profiles: Custom handles, public/private visibility options, and follow/follower relationships.",
      "Verified Creator Program: Developer-managed verification badges backed by server-side deterministic trust analysis.",
      "Collections & Bookmarks: Private post bookmarking and personal workflow organization.",
    ],
  },
  {
    version: "v2.0.0",
    title: "Phase B: Video Processing, OCR & Visual Workflows",
    date: "November 2026",
    badge: "Major",
    summary:
      "Expanded FileFlow beyond images and PDFs into client-side video watermark cleaning, WebAssembly OCR, and customizable multi-step visual workflows.",
    features: [
      "Video Watermark: Frame-by-frame canvas extraction and local re-encoding without cloud upload.",
      "PDF OCR: Client-side text extraction using WebAssembly Tesseract with local English language data.",
      "Workflow Builder: Save and chain repeatable image operations (rotate, crop, resize, convert, compress).",
      "Private File Sharing: Expiring links with scrypt password protection and download limits.",
    ],
  },
  {
    version: "v1.5.0",
    title: "Phase A: Multi-Format Power Tools & File Inspection",
    date: "October 2026",
    badge: "Enhancement",
    summary:
      "Introduced bulk batch processing, in-browser canvas image editing, ZIP archive compression, and detailed file inspection.",
    features: [
      "Bulk Processor: Parallel image conversion and compression with ZIP bundle download.",
      "In-Browser Image Editor: Interactive crop, rotation, flips, aspect ratio presets, and filters.",
      "ZIP Creator & Extractor: Strict zip-bomb protection and directory traversal prevention.",
      "PDF Content Editor: Edit text, reorder pages, duplicate, and stamp metadata without uploading.",
      "File Inspector: Deep byte-level inspection of MIME types, EXIF headers, and PDF catalogs.",
    ],
  },
  {
    version: "v1.0.0",
    title: "Initial Launch: Fast In-Browser File Utilities",
    date: "September 2026",
    badge: "Enhancement",
    summary:
      "The foundation of FileFlow: instant, private file processing running 100% inside your browser using modern WebAssembly and Canvas APIs.",
    features: [
      "Image Converter: High-fidelity WebP, JPEG, and PNG conversion.",
      "Image Compressor: Quality target search and byte reduction.",
      "PDF Merger & Splitter: Combine or extract PDF pages with zero server transmission.",
    ],
  },
];

export default function ChangelogPage() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--ink)" }}>
      {/* Header */}
      <header
        style={{
          borderBottom: "1px solid var(--line)",
          background: "var(--surface)",
          position: "sticky",
          top: 0,
          zIndex: 50,
        }}
      >
        <div
          style={{
            maxWidth: 1100,
            margin: "0 auto",
            padding: "16px 24px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Logo />
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Link href="/app" style={{ fontSize: 13.5, fontWeight: 650, color: "var(--ink)", textDecoration: "none" }}>
              Launch App
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main style={{ maxWidth: 880, margin: "0 auto", padding: "48px 24px 80px" }}>
        <nav aria-label="Breadcrumb" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--muted)", marginBottom: 24 }}>
          <Link href="/" style={{ color: "var(--muted)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}>
            <ArrowLeft size={14} /> Home
          </Link>
          <span>/</span>
          <span style={{ color: "var(--ink)", fontWeight: 600 }}>Changelog</span>
        </nav>

        <div style={{ marginBottom: 44 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 12px", borderRadius: 999, background: "rgba(37,99,235,0.08)", color: "var(--blue)", fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 12 }}>
            <Sparkles size={14} /> Continuous Delivery
          </div>
          <h1 className="font-display" style={{ fontSize: "clamp(32px, 4vw, 44px)", fontWeight: 800, letterSpacing: "-0.03em", margin: "0 0 12px" }}>
            Changelog
          </h1>
          <p style={{ fontSize: 16, color: "var(--muted)", lineHeight: 1.6, margin: 0 }}>
            Discover what’s new in FileFlow. Every update is tested for speed, privacy, and browser-native determinism — zero AI generation, zero third-party cloud uploads.
          </p>
        </div>

        {/* Timeline */}
        <div style={{ display: "grid", gap: 36, position: "relative" }}>
          {RELEASES.map((rel) => (
            <article
              key={rel.version}
              style={{
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: 22,
                padding: "clamp(22px, 3.2vw, 32px)",
                position: "relative",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    style={{
                      fontFamily: "monospace",
                      fontSize: 14,
                      fontWeight: 800,
                      padding: "4px 10px",
                      borderRadius: 8,
                      background: rel.badge === "Latest" ? "var(--ink)" : "var(--bg-soft)",
                      color: rel.badge === "Latest" ? "#fff" : "var(--ink)",
                    }}
                  >
                    {rel.version}
                  </span>
                  <span style={{ fontSize: 11.5, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: rel.badge === "Latest" ? "rgba(37,99,235,0.1)" : "var(--bg-soft)", color: rel.badge === "Latest" ? "var(--blue)" : "var(--muted)" }}>
                    {rel.badge}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--muted)" }}>
                  <Calendar size={13} /> {rel.date}
                </div>
              </div>

              <h2 className="font-display" style={{ fontSize: 21, fontWeight: 750, letterSpacing: "-0.02em", margin: "0 0 10px" }}>
                {rel.title}
              </h2>
              <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.65, margin: "0 0 18px" }}>
                {rel.summary}
              </p>

              <div style={{ borderTop: "1px solid var(--line)", paddingTop: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>
                  Highlights & Updates
                </div>
                <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
                  {rel.features.map((feat, idx) => (
                    <li key={idx} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13.5, lineHeight: 1.55 }}>
                      <CheckCircle2 size={16} style={{ color: "#059669", flexShrink: 0, marginTop: 2 }} />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>

        {/* Bottom CTA */}
        <div style={{ marginTop: 48, textAlign: "center", padding: "36px 20px", borderRadius: 22, background: "var(--surface)", border: "1px solid var(--line)" }}>
          <h3 className="font-display" style={{ fontSize: 20, fontWeight: 750, margin: "0 0 8px" }}>
            Ready to experience FileFlow?
          </h3>
          <p style={{ fontSize: 14, color: "var(--muted)", margin: "0 0 18px" }}>
            Free, fast, and completely private in your browser.
          </p>
          <Link href="/app" className="btn btn-dark" style={{ padding: "12px 22px", fontSize: 14, display: "inline-flex", alignItems: "center", gap: 8 }}>
            Open FileFlow Dashboard <ArrowRight size={15} />
          </Link>
        </div>
      </main>
    </div>
  );
}
