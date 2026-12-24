"use client";
import { motion } from "framer-motion";
import { useState } from "react";
import { Bell, Moon, Globe, ShieldCheck, ChevronRight } from "lucide-react";

const PREFS = [
  { icon: Bell, title: "Task notifications", text: "Get notified when a file is ready. Phase 1 is a local preview — preferences are stored only in this session.", key: "notif" },
  { icon: Moon, title: "Reduce motion", text: "Honours your system setting automatically. FileFlow disables smooth scrolling and parallax when you ask it to.", key: "motion" },
  { icon: Globe, title: "Language & region", text: "English (India) · INR pricing shown by default. Full localisation arrives with accounts.", key: "lang" },
  { icon: ShieldCheck, title: "Privacy", text: "Nothing you select is uploaded in Phase 1. Processing, storage and retention controls ship in Phase 2.", key: "priv" },
];

export default function SettingsPage() {
  const [on, setOn] = useState<Record<string, boolean>>({ notif: true, motion: false });

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 860, marginInline: "auto" }}>
      <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.33, 1, 0.68, 1] }}>
        <p className="eyebrow">Dashboard / Settings</p>
        <h1 className="font-display" style={{ fontSize: "clamp(30px,4vw,40px)", fontWeight: 730, letterSpacing: "-0.035em", marginTop: 14 }}>
          Settings
        </h1>
        <p style={{ fontSize: 15, color: "var(--muted)", marginTop: 8, maxWidth: 560, lineHeight: 1.65 }}>
          A Phase 1 preview of account preferences. Toggles below are session-local — sign-in and syncing arrive later.
        </p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.12, ease: [0.33, 1, 0.68, 1] }}
        style={{ marginTop: 34, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24, padding: 26, display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}
      >
        <span aria-hidden style={{ width: 62, height: 62, borderRadius: 999, background: "linear-gradient(135deg, var(--blue), #8E4EC6)", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 19, fontWeight: 700 }}>
          AR
        </span>
        <div style={{ flex: 1, minWidth: 200 }}>
          <p className="font-display" style={{ fontSize: 19, fontWeight: 700 }}>Alex Rivera</p>
          <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 3 }}>Local preview profile · Starter plan</p>
        </div>
        <span style={{ fontSize: 12, fontWeight: 650, background: "#fdf3e0", color: "#9a6a0a", padding: "6px 12px", borderRadius: 999 }}>
          Sign-in in Phase 2
        </span>
      </motion.div>

      <div style={{ marginTop: 22, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24, overflow: "hidden" }}>
        {PREFS.map((p, i) => {
          const Icon = p.icon;
          const isToggle = p.key === "notif" || p.key === "motion";
          return (
            <motion.div
              key={p.key}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.18 + i * 0.07 }}
              style={{ display: "flex", gap: 16, alignItems: "center", padding: "22px 26px", borderTop: i ? "1px solid var(--line)" : "none" }}
            >
              <span style={{ width: 44, height: 44, borderRadius: 14, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--blue)", flexShrink: 0 }}>
                <Icon size={20} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 15.5, fontWeight: 650 }}>{p.title}</p>
                <p style={{ fontSize: 13.5, lineHeight: 1.6, color: "var(--muted)", marginTop: 3 }}>{p.text}</p>
              </div>
              {isToggle ? (
                <button
                  role="switch"
                  aria-checked={!!on[p.key]}
                  aria-label={p.title}
                  onClick={() => setOn((s) => ({ ...s, [p.key]: !s[p.key] }))}
                  style={{
                    width: 52,
                    height: 30,
                    borderRadius: 999,
                    background: on[p.key] ? "var(--blue)" : "var(--line-2)",
                    position: "relative",
                    flexShrink: 0,
                    transition: "background .3s",
                  }}
                >
                  <motion.span
                    animate={{ x: on[p.key] ? 23 : 3 }}
                    transition={{ type: "spring", stiffness: 500, damping: 32 }}
                    style={{ position: "absolute", top: 3, left: 0, width: 24, height: 24, borderRadius: 999, background: "#fff", boxShadow: "0 2px 6px rgba(0,0,0,.2)" }}
                  />
                </button>
              ) : (
                <ChevronRight size={18} style={{ color: "var(--faint)", flexShrink: 0 }} />
              )}
            </motion.div>
          );
        })}
      </div>
    </main>
  );
}
