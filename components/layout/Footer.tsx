import Link from "next/link";
import Logo from "./Logo";
import { TOOLS } from "@/lib/tools";

export default function Footer() {
  return (
    <footer style={{ background: "var(--ink)", color: "#fff", padding: "80px 0 36px" }}>
      <div className="wrap">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))",
            gap: 44,
            paddingBottom: 56,
            borderBottom: "1px solid rgba(255,255,255,.14)",
          }}
        >
          <div>
            <Logo dark />
            <p style={{ fontSize: 14.5, lineHeight: 1.7, color: "#9aa0ad", marginTop: 18, maxWidth: 280 }}>
              Every file. One simple workflow. Phase 1 — the complete frontend,
              ready for processing in Phase 2.
            </p>
          </div>
          <nav aria-label="Tools">
            <p style={{ fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase", color: "#8a8f9a", fontWeight: 700, marginBottom: 18 }}>
              Tools
            </p>
            <ul style={{ listStyle: "none", display: "grid", gap: 11 }}>
              {TOOLS.map((t) => (
                <li key={t.slug}>
                  <Link href={`/app/tools/${t.slug}`} style={{ fontSize: 14.5, color: "#c9cdd6" }}>
                    {t.title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Product">
            <p style={{ fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase", color: "#8a8f9a", fontWeight: 700, marginBottom: 18 }}>
              Product
            </p>
            <ul style={{ listStyle: "none", display: "grid", gap: 11 }}>
              <li><Link href="/#tools" style={{ fontSize: 14.5, color: "#c9cdd6" }}>All tools</Link></li>
              <li><Link href="/#how" style={{ fontSize: 14.5, color: "#c9cdd6" }}>How it works</Link></li>
              <li><Link href="/#pricing" style={{ fontSize: 14.5, color: "#c9cdd6" }}>Pricing</Link></li>
              <li><Link href="/app" style={{ fontSize: 14.5, color: "#c9cdd6" }}>Dashboard</Link></li>
            </ul>
          </nav>
          <nav aria-label="Company">
            <p style={{ fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase", color: "#8a8f9a", fontWeight: 700, marginBottom: 18 }}>
              Company
            </p>
            <ul style={{ listStyle: "none", display: "grid", gap: 11 }}>
              <li><Link href="/#faq" style={{ fontSize: 14.5, color: "#c9cdd6" }}>FAQ</Link></li>
              <li><Link href="/app/settings" style={{ fontSize: 14.5, color: "#c9cdd6" }}>Settings</Link></li>
              <li><a href="mailto:hello@fileflow.app" style={{ fontSize: 14.5, color: "#c9cdd6" }}>hello@fileflow.app</a></li>
            </ul>
          </nav>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            paddingTop: 26,
            fontSize: 13,
            color: "#7c818e",
          }}
        >
          <p>© 2026 FileFlow. Phase 1 frontend preview.</p>
          <p>Convert · Compress · Merge · Split · Resize</p>
        </div>
      </div>
    </footer>
  );
}
