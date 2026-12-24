"use client";
import { motion } from "framer-motion";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  Download,
  FileImage,
  FileText,
  FolderSync,
  Layers,
  Minimize2,
  RefreshCw,
  Scaling,
  Scissors,
  Search,
  Upload,
} from "lucide-react";
import UploadZone from "../landing/UploadZone";
import { TOOLS, RECENT_ACTIVITY, type ToolSlug } from "@/lib/tools";

const ICONS: Record<ToolSlug, typeof RefreshCw> = {
  "image-converter": RefreshCw,
  "image-compressor": Minimize2,
  "image-resizer": Scaling,
  "pdf-merger": Layers,
  "pdf-splitter": Scissors,
  "file-converter": FolderSync,
};

const FILTERS = ["All tools", "Image tools", "PDF tools"] as const;
type Filter = (typeof FILTERS)[number];

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07 } },
};
const item = {
  hidden: { opacity: 0, y: 26 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: [0.33, 1, 0.68, 1] as const } },
};

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  Ready: { bg: "#e6f6ef", fg: "#0b7a52" },
  Processing: { bg: "#e8eeff", fg: "#245bff" },
  Preview: { bg: "#fdf3e0", fg: "#9a6a0a" },
};

export default function DashboardHome({ initialFilter = "All tools" }: { initialFilter?: Filter }) {
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [query, setQuery] = useState("");

  const tools = useMemo(
    () =>
      TOOLS.filter(
        (t) =>
          (filter === "All tools" || t.category === filter || t.category === "All tools") &&
          (t.title + t.short).toLowerCase().includes(query.toLowerCase())
      ),
    [filter, query]
  );

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 1240, marginInline: "auto" }}>
      {/* header */}
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 20, flexWrap: "wrap" }}
      >
        <motion.div variants={item}>
          <h1 className="font-display" style={{ fontSize: "clamp(30px,4vw,42px)", fontWeight: 730, letterSpacing: "-0.035em", lineHeight: 1.08 }}>
            Good morning. <span className="font-serif-i" style={{ color: "var(--blue)", fontWeight: 400 }}>Ready to work?</span>
          </h1>
          <p style={{ fontSize: 15, color: "var(--muted)", marginTop: 8 }}>
            Pick up where you left off, or start something new.
          </p>
        </motion.div>

        <motion.div variants={item} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 9,
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 999,
              padding: "11px 17px",
              minWidth: 210,
            }}
          >
            <Search size={16} style={{ color: "var(--muted)", flexShrink: 0 }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools…"
              aria-label="Search tools"
              style={{ border: "none", outline: "none", background: "transparent", fontSize: 14, width: "100%" }}
            />
          </label>
          <button
            aria-label="Notifications"
            style={{ width: 44, height: 44, borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", position: "relative" }}
          >
            <Bell size={18} />
            <span style={{ position: "absolute", top: 10, right: 12, width: 7, height: 7, borderRadius: 999, background: "var(--blue)" }} />
          </button>
          <span
            aria-hidden
            style={{
              width: 44,
              height: 44,
              borderRadius: 999,
              background: "linear-gradient(135deg, var(--blue), #8E4EC6)",
              color: "#fff",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            AR
          </span>
          <a href="#upload" className="btn btn-dark" style={{ padding: "13px 20px", fontSize: 14 }}>
            <Upload size={16} /> Upload
          </a>
        </motion.div>
      </motion.div>

      {/* upload */}
      <motion.section
        id="upload"
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.15, ease: [0.33, 1, 0.68, 1] }}
        style={{
          marginTop: 34,
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: 26,
          padding: "clamp(20px,3vw,32px)",
          scrollMarginTop: 90,
        }}
        aria-label="Upload a file"
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18, flexWrap: "wrap", gap: 8 }}>
          <h2 className="font-display" style={{ fontSize: 19, fontWeight: 700, letterSpacing: "-0.02em" }}>
            Start a new task
          </h2>
          <p style={{ fontSize: 13, color: "var(--muted)" }}>Phase 1: files stay in your browser — pick a tool below to continue.</p>
        </div>
        <UploadZone hint="Images & PDFs · up to 50 MB in this preview" />
      </motion.section>

      {/* tools */}
      <section id="tools" style={{ marginTop: 48, scrollMarginTop: 90 }} aria-label="Tools">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
          <h2 className="font-display" style={{ fontSize: 24, fontWeight: 720, letterSpacing: "-0.025em" }}>
            Your tools
          </h2>
          <div role="tablist" aria-label="Filter tools" style={{ display: "flex", gap: 6, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 999, padding: 5 }}>
            {FILTERS.map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                style={{
                  padding: "8px 16px",
                  borderRadius: 999,
                  fontSize: 13.5,
                  fontWeight: 600,
                  background: filter === f ? "var(--ink)" : "transparent",
                  color: filter === f ? "#fff" : "var(--ink-2)",
                  transition: "background .25s, color .25s",
                }}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <motion.div
          key={filter + query}
          variants={container}
          initial="hidden"
          animate="show"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,300px),1fr))",
            gap: 18,
            marginTop: 24,
          }}
        >
          {tools.map((tool) => {
            const Icon = ICONS[tool.slug];
            return (
              <motion.div variants={item} key={tool.slug}>
                <Link
                  href={`/app/tools/${tool.slug}`}
                  style={{
                    display: "block",
                    height: "100%",
                    background: "var(--surface)",
                    border: "1px solid var(--line)",
                    borderRadius: 22,
                    padding: 24,
                    transition: "transform .4s var(--ease-out), border-color .3s, box-shadow .4s",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "translateY(-5px)";
                    e.currentTarget.style.borderColor = "var(--line-2)";
                    e.currentTarget.style.boxShadow = "0 24px 44px -22px rgba(17,19,24,.28)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.boxShadow = "none";
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      width: 50,
                      height: 50,
                      borderRadius: 16,
                      background: `${tool.accent}14`,
                      color: tool.accent,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon size={24} />
                  </span>
                  <h3 className="font-display" style={{ fontSize: 18.5, fontWeight: 700, letterSpacing: "-0.02em", marginTop: 16 }}>
                    {tool.title}
                  </h3>
                  <p style={{ fontSize: 14, lineHeight: 1.6, color: "var(--muted)", marginTop: 6 }}>{tool.short}</p>
                  <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 20 }}>
                    <span style={{ fontSize: 12, fontWeight: 650, color: "var(--faint)", letterSpacing: "0.04em" }}>{tool.formats}</span>
                    <span
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 999,
                        background: "var(--bg-soft)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <ArrowUpRight size={16} />
                    </span>
                  </span>
                </Link>
              </motion.div>
            );
          })}
          {!tools.length && (
            <p style={{ gridColumn: "1/-1", textAlign: "center", color: "var(--muted)", padding: 30, fontSize: 15 }}>
              No tools match “{query}”. Try another search.
            </p>
          )}
        </motion.div>
      </section>

      {/* recent activity */}
      <section id="recent" style={{ marginTop: 52, scrollMarginTop: 90 }} aria-label="Recent activity">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 className="font-display" style={{ fontSize: 24, fontWeight: 720, letterSpacing: "-0.025em" }}>
            Recent activity
          </h2>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>Mock data · Phase 1</span>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.8, ease: [0.33, 1, 0.68, 1] }}
          style={{
            marginTop: 20,
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: 22,
            overflow: "hidden",
          }}
        >
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
              <thead>
                <tr style={{ textAlign: "left", fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--faint)" }}>
                  <th style={{ padding: "16px 22px", fontWeight: 650 }}>File</th>
                  <th style={{ padding: "16px 12px", fontWeight: 650 }}>Tool</th>
                  <th style={{ padding: "16px 12px", fontWeight: 650 }}>Date</th>
                  <th style={{ padding: "16px 12px", fontWeight: 650 }}>Status</th>
                  <th style={{ padding: "16px 22px", fontWeight: 650, textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {RECENT_ACTIVITY.map((r) => {
                  const isPdf = r.type.startsWith("PDF");
                  const st = STATUS_STYLE[r.status];
                  return (
                    <tr key={r.name} style={{ borderTop: "1px solid var(--line)" }}>
                      <td style={{ padding: "15px 22px" }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          <span style={{ width: 36, height: 36, borderRadius: 11, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: isPdf ? "#E5484D" : "var(--blue)", flexShrink: 0 }}>
                            {isPdf ? <FileText size={17} /> : <FileImage size={17} />}
                          </span>
                          <span>
                            <span style={{ display: "block", fontSize: 14, fontWeight: 620 }}>{r.name}</span>
                            <span style={{ fontSize: 12, color: "var(--muted)" }}>{r.type}</span>
                          </span>
                        </span>
                      </td>
                      <td style={{ padding: "15px 12px", fontSize: 13.5, color: "var(--ink-2)" }}>{r.tool}</td>
                      <td style={{ padding: "15px 12px", fontSize: 13.5, color: "var(--muted)", whiteSpace: "nowrap" }}>{r.date}</td>
                      <td style={{ padding: "15px 12px" }}>
                        <span style={{ fontSize: 12, fontWeight: 650, background: st.bg, color: st.fg, padding: "5px 11px", borderRadius: 999, whiteSpace: "nowrap" }}>
                          {r.status}
                        </span>
                      </td>
                      <td style={{ padding: "15px 22px", textAlign: "right" }}>
                        <button
                          aria-label={`Download ${r.name} (preview)`}
                          title="Available in Phase 2"
                          style={{ width: 36, height: 36, borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--muted)" }}
                        >
                          <Download size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </motion.div>
        <p style={{ fontSize: 12.5, color: "var(--faint)", marginTop: 12 }}>
          Records shown are illustrative. Real history arrives with accounts in Phase 2.
        </p>
      </section>
    </main>
  );
}
