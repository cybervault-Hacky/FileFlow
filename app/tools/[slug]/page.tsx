import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check, ShieldCheck, Zap } from "lucide-react";
import Logo from "@/components/layout/Logo";
import { TOOLS, toolBySlug } from "@/lib/tools";

/** Public SEO landing pages — one substantive page per tool with unique
 *  metadata and copy, each linking straight into the working in-app tool.
 *  Content is drawn from the tool registry (real capabilities/limits). */

export function generateStaticParams() {
  return TOOLS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (!TOOLS.some((t) => t.slug === slug)) return {};
  const tool = toolBySlug(slug);
  const description = tool.seoDescription ?? tool.description;
  return {
    title: `${tool.title} — Free Online, No Upload | FileFlow`,
    description,
    alternates: { canonical: `/tools/${tool.slug}` },
    openGraph: {
      title: `${tool.title} — FileFlow`,
      description,
      type: "website",
      url: `/tools/${tool.slug}`,
    },
  };
}

export default async function ToolSeoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!TOOLS.some((t) => t.slug === slug)) notFound();
  const tool = toolBySlug(slug);
  const related = TOOLS.filter((t) => t.slug !== tool.slug && (t.category === tool.category || t.category === "All tools")).slice(0, 3);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: `FileFlow ${tool.title}`,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Web",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    description: tool.seoDescription ?? tool.description,
  };

  return (
    <main style={{ minHeight: "100dvh", background: "var(--bg)" }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header style={{ borderBottom: "1px solid var(--line)", background: "var(--surface)" }}>
        <div style={{ maxWidth: 880, margin: "0 auto", padding: "16px 22px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <Link href="/" aria-label="FileFlow home">
            <Logo />
          </Link>
          <nav style={{ display: "flex", gap: 18, fontSize: 14, fontWeight: 650 }} aria-label="Main">
            <Link href="/">Home</Link>
            <Link href="/app#tools">All tools</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </header>

      <div style={{ maxWidth: 880, margin: "0 auto", padding: "clamp(36px,6vw,72px) 22px 80px" }}>
        <p className="eyebrow">{tool.category} · {tool.formats}</p>
        <h1 className="font-display" style={{ fontSize: "clamp(34px,5.4vw,56px)", fontWeight: 740, letterSpacing: "-0.04em", lineHeight: 1.04, marginTop: 16 }}>
          {tool.title}
        </h1>
        <p style={{ fontSize: 17.5, color: "var(--ink-2)", lineHeight: 1.7, marginTop: 18, maxWidth: 680 }}>
          {tool.seoDescription ?? tool.description}
        </p>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 30 }}>
          <Link href={`/app/tools/${tool.slug}`} className="btn btn-blue" style={{ padding: "15px 28px" }}>
            Open the {tool.title} <ArrowRight size={16} aria-hidden />
          </Link>
          <Link href="/app#tools" className="btn btn-ghost" style={{ padding: "15px 26px" }}>
            Browse all tools
          </Link>
        </div>

        <p style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, color: "var(--muted)", marginTop: 18 }}>
          <ShieldCheck size={16} style={{ color: "var(--blue)", flexShrink: 0 }} aria-hidden />
          Runs entirely in your browser — your files are never uploaded to a server.
        </p>

        {tool.highlights && (
          <section aria-label={`${tool.title} highlights`} style={{ marginTop: 52 }}>
            <h2 className="font-display" style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" }}>What it does</h2>
            <ul style={{ listStyle: "none", padding: 0, margin: "18px 0 0", display: "grid", gap: 12 }}>
              {tool.highlights.map((h) => (
                <li key={h} style={{ display: "flex", gap: 11, alignItems: "flex-start", fontSize: 15.5, color: "var(--ink-2)", lineHeight: 1.6 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, borderRadius: 8, background: "var(--blue-soft)", color: "var(--blue)", flexShrink: 0, marginTop: 1 }}>
                    <Check size={14} aria-hidden />
                  </span>
                  {h}
                </li>
              ))}
            </ul>
          </section>
        )}

        {tool.limitations && (
          <section aria-label={`${tool.title} limitations`} style={{ marginTop: 40, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 20, padding: "20px 22px" }}>
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 8px", display: "flex", gap: 8, alignItems: "center" }}>
              <Zap size={16} style={{ color: "var(--blue)" }} aria-hidden /> Good to know
            </h2>
            <p style={{ fontSize: 14.5, color: "var(--muted)", lineHeight: 1.65, margin: 0 }}>{tool.limitations}</p>
          </section>
        )}

        <section aria-label="How FileFlow tools work" style={{ marginTop: 52 }}>
          <h2 className="font-display" style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" }}>How it works</h2>
          <ol style={{ margin: "18px 0 0", paddingLeft: 22, display: "grid", gap: 10, fontSize: 15.5, color: "var(--ink-2)", lineHeight: 1.65 }}>
            <li>Open the tool and add your file — it stays on your device.</li>
            <li>Adjust the settings; previews show the real processed result.</li>
            <li>Download the output. No uploads, no queues, no waiting on a server.</li>
          </ol>
        </section>

        {related.length > 0 && (
          <section aria-label="Related tools" style={{ marginTop: 52 }}>
            <h2 className="font-display" style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" }}>Related tools</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,240px),1fr))", gap: 14, marginTop: 18 }}>
              {related.map((r) => (
                <Link key={r.slug} href={`/tools/${r.slug}`} style={{ display: "block", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 18, padding: "18px 20px" }}>
                  <strong style={{ fontSize: 15.5 }}>{r.title}</strong>
                  <span style={{ display: "block", fontSize: 13.5, color: "var(--muted)", marginTop: 6, lineHeight: 1.55 }}>{r.short}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 13, fontWeight: 650, color: "var(--blue)", marginTop: 12 }}>
                    Learn more <ArrowRight size={13} aria-hidden />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>

      <footer style={{ borderTop: "1px solid var(--line)", padding: "22px", textAlign: "center", fontSize: 13, color: "var(--faint)" }}>
        FileFlow — every file, one simple workflow. Processed locally in your browser.
      </footer>
    </main>
  );
}
