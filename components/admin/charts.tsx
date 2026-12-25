"use client";
/**
 * Premium chart primitives for the Developer Control Center.
 *
 * Every datum rendered here comes from the genuine ff_admin_stats /
 * ff_admin_analytics RPCs — these components only shape presentation:
 * axes, gridlines, hover crosshair + tooltip, legend toggles,
 * entrance animation (suppressed under prefers-reduced-motion), and
 * honest empty states. No values are invented, interpolated or
 * rounded into existence; percentage changes are computed by callers
 * from real current/previous window totals and render "—" when a
 * previous window has no data instead of fabricating a baseline.
 */
import { motion } from "framer-motion";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { BarChart3, Minus, TrendingDown, TrendingUp } from "lucide-react";
import { useReducedMotionSafe } from "@/components/animations/useReducedMotionSafe";

export interface SeriesPoint {
  date: string;
  count: number;
}

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  data: SeriesPoint[];
}

export function fmtNum(n: number | undefined | null): string {
  return (n ?? 0).toLocaleString();
}

function fmtCompact(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, "")}k`;
  return fmtNum(n);
}

function shortDate(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

function fullDate(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function sumSeries(data: SeriesPoint[]): number {
  return data.reduce((acc, d) => acc + d.count, 0);
}

/** Tool slug → display name + genuine category (slug prefix classification). */
export function toolCategory(toolType: string): "Image" | "PDF" | "Other" {
  if (toolType.startsWith("image")) return "Image";
  if (toolType.startsWith("pdf")) return "PDF";
  return "Other";
}

const CATEGORY_COLORS: Record<"Image" | "PDF" | "Other", string> = {
  Image: "#245bff",
  PDF: "#8E4EC6",
  Other: "#9aa3b2",
};

function prettyTool(toolType: string): string {
  return toolType
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

const srOnly: React.CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
};

/** Consistent chart card shell: title, description, optional right slot. */
export function ChartCard({
  title,
  description,
  right,
  children,
  style,
}: {
  title: string;
  description?: string;
  right?: ReactNode;
  children: ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        background: "var(--surface)",
        border: "1px solid var(--line)",
        borderRadius: 24,
        padding: "22px 24px",
        boxShadow: "0 1px 2px rgba(17,19,24,.04), 0 12px 32px -24px rgba(17,19,24,.25)",
        minWidth: 0,
        ...style,
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ minWidth: 0 }}>
          <h3 className="font-display" style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-0.015em", margin: 0 }}>
            {title}
          </h3>
          {description ? (
            <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "4px 0 0", lineHeight: 1.55 }}>{description}</p>
          ) : null}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

/** Honest empty state — rendered instead of a chart with invented values. */
export function ChartEmpty({
  title = "No activity yet",
  body = "When real activity is recorded it will appear here automatically. Nothing is shown in its place.",
  compact = false,
}: {
  title?: string;
  body?: string;
  compact?: boolean;
}) {
  return (
    <div
      style={{
        border: "1.5px dashed var(--line-2)",
        borderRadius: 18,
        padding: compact ? "22px 18px" : "36px 24px",
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 42,
          height: 42,
          borderRadius: 13,
          background: "var(--blue-soft)",
          color: "var(--blue)",
          marginBottom: 4,
        }}
        aria-hidden
      >
        <BarChart3 size={20} />
      </span>
      <p style={{ fontSize: 14.5, fontWeight: 650, margin: 0 }}>{title}</p>
      <p style={{ fontSize: 13, color: "var(--muted)", margin: 0, maxWidth: 420, lineHeight: 1.6 }}>{body}</p>
    </div>
  );
}

/** Shimmer placeholder blocks (animation disabled for reduced motion in CSS). */
export function ChartSkeleton({ height = 190 }: { height?: number }) {
  return (
    <div aria-hidden style={{ display: "grid", gap: 12 }}>
      <div className="cc-skeleton" style={{ height: 16, width: "42%" }} />
      <div className="cc-skeleton" style={{ height, width: "100%" }} />
      <div className="cc-skeleton" style={{ height: 13, width: "64%" }} />
    </div>
  );
}

/**
 * Percentage change vs a previous genuine window.
 * previous <= 0 renders an honest "—" (no baseline to compare with).
 */
export function DeltaChip({
  current,
  previous,
  invert = false,
  label = "vs previous period",
}: {
  current: number;
  previous: number;
  /** true when a decrease is the good outcome (e.g. credits consumed). */
  invert?: boolean;
  label?: string;
}) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) {
    return (
      <span style={{ fontSize: 12, color: "var(--faint)", fontWeight: 600 }} title={`No data in the ${label} to compare against`}>
        — {label}
      </span>
    );
  }
  const pct = ((current - previous) / previous) * 100;
  const flat = Math.abs(pct) < 0.05;
  const good = flat ? null : invert ? pct < 0 : pct > 0;
  const Icon = flat ? Minus : pct > 0 ? TrendingUp : TrendingDown;
  const text = `${Math.abs(pct) >= 100 ? Math.round(Math.abs(pct)) : Math.abs(pct).toFixed(1).replace(/\.0$/, "")}%`;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "3px 10px",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        whiteSpace: "nowrap",
        color: good === null ? "var(--muted)" : good ? "#0b6e4c" : "#b91c1c",
        background: good === null ? "var(--bg-soft)" : good ? "#e6f6ef" : "#fef2f2",
      }}
      aria-label={`${pct > 0 ? "Up" : pct < 0 ? "Down" : "No change"} ${text} ${label}`}
    >
      <Icon size={13} aria-hidden />
      {text}
      <span style={{ fontWeight: 600, color: "var(--muted)" }}>{label}</span>
    </span>
  );
}

// ------------------------------------------------------------------ area chart
function niceMax(raw: number): number {
  if (raw <= 1) return 1;
  const exp = Math.floor(Math.log10(raw));
  const base = Math.pow(10, exp);
  const frac = raw / base;
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10;
  return nice * base;
}

/** Catmull-Rom → cubic Bézier smoothing for a polyline point list. */
function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length < 2) return pts.length ? `M${pts[0].x},${pts[0].y}` : "";
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

export function ActivityChart({
  series,
  height = 280,
  emptyTitle,
}: {
  series: ChartSeries[];
  height?: number;
  emptyTitle?: string;
}) {
  const reduce = useReducedMotionSafe();
  const uid = useId().replace(/[:]/g, "");
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hidden, setHidden] = useState<string[]>([]);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      setWidth(Math.max(270, Math.floor(el.getBoundingClientRect().width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dates = series[0]?.data.map((d) => d.date) ?? [];
  const visible = series.filter((s) => !hidden.includes(s.id));
  const allZero = series.every((s) => s.data.every((d) => d.count === 0));
  const totals = series.map((s) => ({ id: s.id, label: s.label, color: s.color, total: sumSeries(s.data) }));

  if (!dates.length || allZero) {
    return (
      <ChartEmpty
        title={emptyTitle ?? "No activity in this period"}
        body="There are no recorded operations or sign-ups in the selected window yet. Counts appear here as soon as real activity happens."
      />
    );
  }

  const padL = width < 430 ? 36 : 46;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const plotW = Math.max(50, width - padL - padR);
  const plotH = Math.max(50, height - padT - padB);
  const maxVal = niceMax(Math.max(1, ...visible.flatMap((s) => s.data.map((d) => d.count))));
  const x = (i: number) => padL + (dates.length <= 1 ? plotW / 2 : (i / (dates.length - 1)) * plotW);
  const y = (v: number) => padT + plotH - (Math.min(v, maxVal) / maxVal) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxVal * f));
  const labelStep = Math.max(1, Math.ceil(dates.length / 6));

  const toggle = (id: string) => {
    setHidden((h) => {
      if (h.includes(id)) return h.filter((x2) => x2 !== id);
      if (visible.length <= 1) return h; // always keep one series visible
      return [...h, id];
    });
  };

  const indexFromClientX = (clientX: number) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const ratio = (clientX - rect.left - padL) / plotW;
    return Math.max(0, Math.min(dates.length - 1, Math.round(ratio * (dates.length - 1))));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    setHover((h) => {
      const cur = h ?? dates.length - 1;
      if (e.key === "Home") return 0;
      if (e.key === "End") return dates.length - 1;
      return Math.max(0, Math.min(dates.length - 1, cur + (e.key === "ArrowRight" ? 1 : -1)));
    });
  };

  const hoverRatio = hover !== null ? x(hover) / width : 0;
  const tooltipShift = hover === null ? "-50%" : hoverRatio < 0.14 ? "-8%" : hoverRatio > 0.86 ? "-92%" : "-50%";

  return (
    <div>
      {/* legend with working toggles */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }} role="group" aria-label="Toggle chart series">
        {totals.map((t) => {
          const off = hidden.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={!off}
              onClick={() => toggle(t.id)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                padding: "6px 12px",
                borderRadius: 999,
                border: `1px solid ${off ? "var(--line)" : "var(--line-2)"}`,
                background: off ? "transparent" : "var(--surface)",
                fontSize: 12.5,
                fontWeight: 600,
                color: "var(--ink-2)",
                cursor: "pointer",
                opacity: off ? 0.55 : 1,
                transition: "opacity .2s, background .2s",
              }}
            >
              <span style={{ width: 10, height: 10, borderRadius: 999, background: off ? "var(--faint)" : t.color, flexShrink: 0 }} aria-hidden />
              {t.label}
              <strong style={{ color: "var(--ink)" }}>{fmtNum(t.total)}</strong>
            </button>
          );
        })}
      </div>

      <div
        ref={wrapRef}
        tabIndex={0}
        role="img"
        aria-label={`Activity chart. ${totals.map((t) => `${t.label}: ${fmtNum(t.total)} total`).join(". ")}. Use left and right arrow keys to inspect individual days.`}
        onKeyDown={onKeyDown}
        onPointerMove={(e) => setHover(indexFromClientX(e.clientX))}
        onPointerDown={(e) => setHover(indexFromClientX(e.clientX))}
        onPointerLeave={() => setHover(null)}
        className="cc-chart-focus"
        style={{ position: "relative", width: "100%", touchAction: "pan-y" }}
      >
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: "block", width: "100%", height: "auto", maxWidth: width }} aria-hidden="true">
          <defs>
            {visible.map((s) => (
              <linearGradient key={s.id} id={`${uid}-${s.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={t === 0 ? 1.2 : 0.7} strokeDasharray={t === 0 ? undefined : "3 4"} />
              <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--faint)">{fmtCompact(t)}</text>
            </g>
          ))}
          {dates.map((d, i) =>
            i % labelStep === 0 || i === dates.length - 1 ? (
              <text key={d} x={x(i)} y={height - 8} textAnchor={i === dates.length - 1 ? "end" : i === 0 ? "start" : "middle"} fontSize={11} fill="var(--faint)">
                {shortDate(d)}
              </text>
            ) : null
          )}
          {visible.map((s, si) => {
            const pts = s.data.map((d, i) => ({ x: x(i), y: y(d.count) }));
            const line = smoothPath(pts);
            const area = `${line}L${x(pts.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
            return (
              <g key={s.id}>
                <motion.path d={area} fill={`url(#${uid}-${s.id})`} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: reduce ? 0 : 0.25 + si * 0.12 }} />
                <motion.path
                  d={line}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={reduce ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: reduce ? 0 : 0.9, delay: si * 0.12, ease: [0.22, 1, 0.36, 1] }}
                />
                <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />
              </g>
            );
          })}
          {hover !== null && visible.length > 0 ? (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + plotH} stroke="var(--line-2)" strokeWidth={1} strokeDasharray="3 3" />
              {visible.map((s) => (
                <circle key={s.id} cx={x(hover)} cy={y(s.data[hover]?.count ?? 0)} r={4.5} fill={s.color} stroke="#fff" strokeWidth={2} />
              ))}
            </g>
          ) : null}
        </svg>

        {hover !== null ? (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              top: padT - 4,
              left: `${(x(hover) / width) * 100}%`,
              transform: `translateX(${tooltipShift})`,
              background: "var(--ink)",
              color: "#fff",
              borderRadius: 12,
              padding: "10px 13px",
              fontSize: 12.5,
              lineHeight: 1.5,
              boxShadow: "0 14px 34px -12px rgba(17,19,24,.5)",
              pointerEvents: "none",
              whiteSpace: "nowrap",
              zIndex: 3,
            }}
          >
            <p style={{ margin: "0 0 5px", fontWeight: 700, fontSize: 12 }}>{fullDate(dates[hover])}</p>
            {visible.map((s) => (
              <p key={s.id} style={{ margin: 0, display: "flex", alignItems: "center", gap: 7 }}>
                <span style={{ width: 8, height: 8, borderRadius: 999, background: s.color, flexShrink: 0 }} />
                <span style={{ color: "rgba(255,255,255,.75)" }}>{s.label}</span>
                <strong>{fmtNum(s.data[hover]?.count ?? 0)}</strong>
              </p>
            ))}
          </div>
        ) : null}
      </div>
      <p style={srOnly}>
        {totals.map((t) => `${t.label} total ${fmtNum(t.total)}`).join(". ")}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ bars
export function BarSeries({
  data,
  color = "#245bff",
  height = 150,
  label = "Daily count",
}: {
  data: SeriesPoint[];
  color?: string;
  height?: number;
  label?: string;
}) {
  const reduce = useReducedMotionSafe();
  const [mounted, setMounted] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduce) {
      setMounted(true);
      return;
    }
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, [data, reduce]);

  const max = Math.max(1, ...data.map((d) => d.count));
  const total = sumSeries(data);
  if (!data.length) return <p style={{ color: "var(--muted)", fontSize: 13.5 }}>No data yet.</p>;
  if (total === 0) {
    return <ChartEmpty compact title="No activity in this period" body="Real activity will chart here as soon as it is recorded." />;
  }
  const mid = data[Math.floor(data.length / 2)];
  const last = data[data.length - 1];

  const indexFromClientX = (clientX: number) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || !data.length) return null;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.max(0, Math.min(data.length - 1, Math.floor(ratio * data.length)));
  };

  return (
    <div>
      <div
        ref={wrapRef}
        tabIndex={0}
        role="img"
        aria-label={`${label} bar chart. Total ${fmtNum(total)} across ${data.length} days. Use left and right arrow keys to inspect individual days.`}
        className="cc-chart-focus"
        style={{ position: "relative", touchAction: "pan-y" }}
        onPointerMove={(e) => setHover(indexFromClientX(e.clientX))}
        onPointerDown={(e) => setHover(indexFromClientX(e.clientX))}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
          e.preventDefault();
          setHover((h) => {
            const cur = h ?? data.length - 1;
            if (e.key === "Home") return 0;
            if (e.key === "End") return data.length - 1;
            return Math.max(0, Math.min(data.length - 1, cur + (e.key === "ArrowRight" ? 1 : -1)));
          });
        }}
      >
        <span style={{ position: "absolute", top: -2, right: 0, fontSize: 11, color: "var(--faint)", fontWeight: 600 }}>
          max {fmtNum(max)}
        </span>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height, position: "relative" }}>
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <div key={f} style={{ position: "absolute", left: 0, right: 0, bottom: `${f * 100}%`, height: 0, borderTop: f === 1 ? "1px solid var(--line)" : "1px dashed var(--line)" }} aria-hidden />
          ))}
          {data.map((d, i) => (
            <div
              key={d.date}
              style={{
                flex: 1,
                minWidth: 2,
                height: "100%",
                display: "flex",
                alignItems: "flex-end",
                borderRadius: 6,
                background: hover === i ? "rgba(36,91,255,.06)" : "transparent",
                transition: "background .15s",
              }}
            >
              <div
                title={`${fullDate(d.date)} — ${label}: ${fmtNum(d.count)}`}
                style={{
                  width: "100%",
                  height: mounted ? `${Math.max(1.5, (d.count / max) * 100)}%` : "0%",
                  borderRadius: "4px 4px 0 0",
                  background: `linear-gradient(180deg, ${color}, ${color}99)`,
                  filter: hover === i ? "brightness(1.15)" : undefined,
                  transition: reduce ? "none" : `height .7s cubic-bezier(.22,1,.36,1) ${Math.min(i * 14, 420)}ms, filter .15s`,
                }}
              />
            </div>
          ))}
        </div>
        <div style={{ height: 1, background: "var(--line)" }} aria-hidden />
        {hover !== null && data[hover] ? (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              top: -8,
              left: `${((hover + 0.5) / data.length) * 100}%`,
              transform: `translateX(${hover / data.length < 0.14 ? "-10%" : hover / data.length > 0.86 ? "-90%" : "-50%"})`,
              background: "var(--ink)",
              color: "#fff",
              borderRadius: 10,
              padding: "8px 12px",
              fontSize: 12.5,
              lineHeight: 1.45,
              boxShadow: "0 12px 28px -10px rgba(17,19,24,.5)",
              pointerEvents: "none",
              whiteSpace: "nowrap",
              zIndex: 3,
            }}
          >
            <strong>{fullDate(data[hover].date)}</strong>
            <br />
            {label}: {fmtNum(data[hover].count)}
          </div>
        ) : null}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--faint)", marginTop: 8 }}>
        <span>{shortDate(data[0].date)}</span>
        <span>{mid ? shortDate(mid.date) : ""}</span>
        <span>{shortDate(last.date)}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ donut
export function Donut({
  segments,
  total,
  centerLabel = "users",
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  total: number;
  centerLabel?: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const R = 62;
  const C = 2 * Math.PI * R;
  const denom = total > 0 ? total : segments.reduce((a, s) => a + s.value, 0);
  const active = segments.find((s) => s.label === hover) ?? null;
  let offset = 0;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 22, flexWrap: "wrap" }}>
      <div style={{ position: "relative", width: 168, height: 168, flexShrink: 0 }}>
        <svg width="168" height="168" viewBox="0 0 168 168" role="img" aria-label={`Distribution chart, ${fmtNum(denom)} ${centerLabel} total`}>
          <circle cx="84" cy="84" r={R} fill="none" stroke="var(--blue-soft)" strokeWidth="20" />
          {denom > 0 &&
            segments
              .filter((s) => s.value > 0)
              .map((s) => {
                const len = (s.value / denom) * C;
                const dash = `${Math.max(0, len - 2)} ${C - Math.max(0, len - 2)}`;
                const el = (
                  <circle
                    key={s.label}
                    cx="84"
                    cy="84"
                    r={R}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={hover === s.label ? 23 : 20}
                    strokeDasharray={dash}
                    strokeDashoffset={-offset}
                    transform="rotate(-90 84 84)"
                    style={{ opacity: hover && hover !== s.label ? 0.3 : 1, transition: "opacity .25s, stroke-width .25s, stroke-dasharray .6s ease, stroke-dashoffset .6s ease", cursor: "default" }}
                    onMouseEnter={() => setHover(s.label)}
                    onMouseLeave={() => setHover(null)}
                  >
                    <title>{`${s.label}: ${fmtNum(s.value)} (${((s.value / denom) * 100).toFixed(1)}%)`}</title>
                  </circle>
                );
                offset += len;
                return el;
              })}
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: "none", padding: "0 22px", textAlign: "center" }}>
          {active ? (
            <>
              <span className="font-display" style={{ fontSize: 24, fontWeight: 700 }}>{fmtNum(active.value)}</span>
              <span style={{ fontSize: 11.5, color: "var(--muted)", lineHeight: 1.4 }}>
                {active.label} · {denom > 0 ? ((active.value / denom) * 100).toFixed(1) : "0"}%
              </span>
            </>
          ) : (
            <>
              <span className="font-display" style={{ fontSize: 26, fontWeight: 700 }}>{fmtNum(denom)}</span>
              <span style={{ fontSize: 11, color: "var(--muted)" }}>{centerLabel}</span>
            </>
          )}
        </div>
      </div>
      <div style={{ display: "grid", gap: 4, minWidth: 170, flex: 1 }}>
        {segments.map((s) => (
          <div
            key={s.label}
            onMouseEnter={() => setHover(s.label)}
            onMouseLeave={() => setHover(null)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 13.5,
              padding: "5px 8px",
              borderRadius: 9,
              background: hover === s.label ? "var(--bg-soft)" : "transparent",
              opacity: hover && hover !== s.label ? 0.55 : 1,
              transition: "background .2s, opacity .2s",
            }}
          >
            <span style={{ width: 11, height: 11, borderRadius: 4, background: s.color, flexShrink: 0 }} aria-hidden />
            <span style={{ color: "var(--ink-2)", flex: 1 }}>{s.label}</span>
            <strong>{fmtNum(s.value)}</strong>
            <span style={{ fontSize: 11.5, color: "var(--faint)", minWidth: 44, textAlign: "right" }}>
              {denom > 0 ? `${((s.value / denom) * 100).toFixed(1)}%` : "—"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ tool breakdown
export function ToolBreakdown({ tools }: { tools: Array<{ tool_type: string; count: number }> }) {
  const reduce = useReducedMotionSafe();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (reduce) {
      setMounted(true);
      return;
    }
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, [tools, reduce]);

  if (!tools.length) {
    return <ChartEmpty compact title="No operations recorded yet" body="Tool usage will appear here once files are processed." />;
  }
  const max = Math.max(1, ...tools.map((t) => t.count));
  const total = tools.reduce((a, t) => a + t.count, 0);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {tools.map((t, i) => {
        const cat = toolCategory(t.tool_type);
        const color = CATEGORY_COLORS[cat];
        const share = total > 0 ? (t.count / total) * 100 : 0;
        return (
          <div key={t.tool_type} title={`${prettyTool(t.tool_type)}: ${fmtNum(t.count)} operations (${share.toFixed(1)}%)`}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, fontSize: 13, marginBottom: 5 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                <span style={{ color: "var(--ink-2)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{prettyTool(t.tool_type)}</span>
                <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.04em", padding: "2px 8px", borderRadius: 999, color: "#fff", background: color, flexShrink: 0 }}>{cat}</span>
              </span>
              <span style={{ color: "var(--muted)", whiteSpace: "nowrap" }}>
                <strong style={{ color: "var(--ink)" }}>{fmtNum(t.count)}</strong> · {share.toFixed(1)}%
              </span>
            </div>
            <div style={{ height: 8, borderRadius: 999, background: "var(--blue-soft)", overflow: "hidden" }} aria-hidden>
              <div
                style={{
                  height: "100%",
                  width: mounted ? `${(t.count / max) * 100}%` : "0%",
                  borderRadius: 999,
                  background: `linear-gradient(90deg, ${color}, ${color}b3)`,
                  transition: reduce ? "none" : `width .7s cubic-bezier(.22,1,.36,1) ${Math.min(i * 60, 360)}ms`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
