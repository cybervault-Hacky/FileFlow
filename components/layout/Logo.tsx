export default function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <span
        aria-hidden
        style={{
          width: 34,
          height: 34,
          borderRadius: 10,
          background: "var(--blue)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          overflow: "hidden",
          flexShrink: 0,
        }}
      >
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M4 14c4-8 8 2 12-4" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M4 19c5-7 9 1 15-3" stroke="rgba(255,255,255,.55)" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="19" cy="6" r="2.1" fill="#fff" />
        </svg>
      </span>
      <span
        className="font-display"
        style={{
          fontSize: 19,
          fontWeight: 700,
          letterSpacing: "-0.03em",
          color: dark ? "#fff" : "var(--ink)",
        }}
      >
        File<span style={{ color: "var(--blue)" }}>Flow</span>
      </span>
    </span>
  );
}
