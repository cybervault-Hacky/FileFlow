"use client";
import { motion } from "framer-motion";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Ban, Gift, Loader2, RefreshCw, Ticket } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { authInputStyle } from "@/components/auth/AuthShell";
import { useMembership } from "@/components/membership/useMembership";
import {
  generateCode,
  isValidCodeFormat,
  normalizeCode,
  parseCreditsInput,
  parseMaxUsesInput,
  parseDaysInput,
  REDEEM_MESSAGES,
} from "@/lib/redeem/validate";

/**
 * Settings → Redeem Code.
 * Regular users redeem Developer reward codes (bonus credits, or
 * days of Pro — always the server-stored reward) or friend invitation
 * codes (20 bonus credits for the claimer; the inviter's existing 40
 * is credited server-side). The Developer additionally sees code
 * creation/management here — visibility only: every API route
 * re-verifies the server-resolved Developer tier before acting.
 */

interface RedeemCodeInfo {
  id: string;
  code: string;
  credits: number;
  rewardType: "credits" | "pro_days";
  days: number | null;
  maxUses: number;
  usesCount: number;
  remainingUses: number;
  expiresAt: string | null;
  disabledAt: string | null;
  createdAt: string;
  status: "active" | "disabled" | "expired" | "exhausted";
}

const cardStyle: React.CSSProperties = {
  marginTop: 22,
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 24,
  padding: 26,
};
const sectionTitle: React.CSSProperties = {
  fontSize: 16.5,
  fontWeight: 700,
  letterSpacing: "-0.015em",
  marginBottom: 6,
};
const sectionText: React.CSSProperties = {
  fontSize: 13.5,
  color: "var(--muted)",
  lineHeight: 1.6,
  marginBottom: 16,
};
const fieldLabel: React.CSSProperties = {
  display: "block",
  fontSize: 13,
  fontWeight: 650,
  marginBottom: 8,
};
const okStyle: React.CSSProperties = {
  marginTop: 12,
  fontSize: 13.5,
  color: "#0b6e4c",
  fontWeight: 600,
  lineHeight: 1.6,
};
const errStyle: React.CSSProperties = {
  marginTop: 12,
  fontSize: 13.5,
  color: "#b3261e",
  fontWeight: 600,
  lineHeight: 1.6,
};

function rewardDescription(c: Pick<RedeemCodeInfo, "rewardType" | "credits" | "days">): string {
  return c.rewardType === "pro_days" ? `${c.days ?? "?"} days of Pro` : `${c.credits} credits`;
}

const STATUS_CHIP: Record<RedeemCodeInfo["status"], { label: string; bg: string; fg: string }> = {
  active: { label: "Active", bg: "#e6f6ef", fg: "#0b6e4c" },
  disabled: { label: "Disabled", bg: "var(--bg-soft)", fg: "var(--ink-2)" },
  expired: { label: "Expired", bg: "#fdf3e0", fg: "#9a6a0a" },
  exhausted: { label: "Used up", bg: "#eef1ff", fg: "#245bff" },
};

async function postJson(url: string, payload: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

export default function RedeemSection() {
  const { user } = useAuth();
  const membership = useMembership();
  const isDeveloper = membership.tier === "developer";

  /* claim */
  const [code, setCode] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimOk, setClaimOk] = useState<string | null>(null);
  const [claimErr, setClaimErr] = useState<string | null>(null);

  /* developer code management */
  const [codes, setCodes] = useState<RedeemCodeInfo[] | null>(null);
  const [codesLoading, setCodesLoading] = useState(false);
  const [codesErr, setCodesErr] = useState<string | null>(null);
  const [newCode, setNewCode] = useState("");
  const [newCredits, setNewCredits] = useState("40");
  const [newRewardType, setNewRewardType] = useState<"credits" | "pro_days">("credits");
  const [newDays, setNewDays] = useState("");
  const [newMaxUses, setNewMaxUses] = useState("1");
  const [newExpiry, setNewExpiry] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createMsg, setCreateMsg] = useState<string | null>(null);
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [disablingId, setDisablingId] = useState<string | null>(null);

  const loadCodes = useCallback(async () => {
    setCodesLoading(true);
    setCodesErr(null);
    try {
      const res = await fetch("/api/redeem/codes", { credentials: "same-origin" });
      const body = (await res.json().catch(() => ({}))) as { codes?: RedeemCodeInfo[]; message?: string };
      if (!res.ok) {
        setCodesErr(body.message ?? "Couldn’t load your codes right now.");
        setCodes([]);
      } else {
        setCodes(body.codes ?? []);
      }
    } catch {
      setCodesErr("Couldn’t reach the server to load your codes.");
      setCodes([]);
    } finally {
      setCodesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isDeveloper) void loadCodes();
  }, [isDeveloper, loadCodes]);

  const handleClaim = async (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeCode(code);
    setClaimOk(null);
    setClaimErr(null);
    if (!normalized) {
      setClaimErr(REDEEM_MESSAGES.invalid_code);
      return;
    }
    setClaimBusy(true);
    try {
      const { status, body } = await postJson("/api/redeem/claim", { code: normalized });
      if (status >= 200 && status < 300 && body.ok === true) {
        const credits = typeof body.credits === "number" ? body.credits : null;
        const rewardType = body.rewardType === "pro_days" ? "pro_days" : "credits";
        const days = typeof body.days === "number" ? body.days : null;
        const tierLabel = typeof body.tier === "string" && body.tier ? body.tier : "Pro";
        const expiresAt = typeof body.expiresAt === "string" ? body.expiresAt : null;
        setClaimOk(
          body.kind === "referral"
            ? `Code redeemed — ${credits ?? 20} bonus credits were added to your account, and your friend earned 40 bonus credits too. Welcome to FileFlow!`
            : rewardType === "pro_days"
              ? `Code redeemed — ${tierLabel} is now active for ${days ?? "?"} days${expiresAt ? ` (until ${new Date(expiresAt).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })})` : ""}. Your previous membership returns automatically when it ends.`
              : `Code redeemed — ${credits ?? ""} bonus credits were added to your account. They never expire.`
        );
        setCode("");
      } else {
        setClaimErr(
          typeof body.message === "string" ? body.message : "That didn’t work — please try again."
        );
      }
    } catch {
      setClaimErr("Couldn’t reach the server — check your connection and try again.");
    } finally {
      setClaimBusy(false);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreateMsg(null);
    setCreateErr(null);

    const isProDays = newRewardType === "pro_days";
    const credits = isProDays ? null : parseCreditsInput(newCredits);
    if (!isProDays && credits === null) {
      setCreateErr(REDEEM_MESSAGES.invalid_credits);
      return;
    }
    const days = isProDays ? parseDaysInput(newDays) : null;
    if (isProDays && days === null) {
      setCreateErr(REDEEM_MESSAGES.invalid_days);
      return;
    }
    const maxUses = parseMaxUsesInput(newMaxUses);
    if (maxUses === null) {
      setCreateErr(REDEEM_MESSAGES.invalid_max_uses);
      return;
    }
    const normalized = normalizeCode(newCode);
    if (normalized && !isValidCodeFormat(normalized)) {
      setCreateErr(REDEEM_MESSAGES.invalid_code_format);
      return;
    }
    let expiresAt: string | undefined;
    if (newExpiry) {
      const ts = Date.parse(newExpiry);
      if (!Number.isFinite(ts) || ts <= Date.now()) {
        setCreateErr(REDEEM_MESSAGES.invalid_expiry);
        return;
      }
      expiresAt = new Date(ts).toISOString();
    }

    setCreateBusy(true);
    try {
      const { status, body } = await postJson("/api/redeem/codes", {
        code: normalized || undefined,
        rewardType: newRewardType,
        credits: credits ?? undefined,
        days: days ?? undefined,
        maxUses,
        expiresAt,
      });
      if (status >= 200 && status < 300) {
        const created = body.code as RedeemCodeInfo | undefined;
        setCreateMsg(
          created
            ? `Code ${created.code} created — ${rewardDescription(created)}, up to ${created.maxUses} use${created.maxUses === 1 ? "" : "s"}.`
            : "Code created."
        );
        setNewCode("");
        setNewExpiry("");
        void loadCodes();
      } else {
        setCreateErr(
          typeof body.message === "string" ? body.message : "Couldn’t create the code — please try again."
        );
      }
    } catch {
      setCreateErr("Couldn’t reach the server — check your connection and try again.");
    } finally {
      setCreateBusy(false);
    }
  };

  const handleDisable = async (id: string) => {
    setCreateErr(null);
    setDisablingId(id);
    try {
      const { status, body } = await postJson("/api/redeem/codes/disable", { id });
      if (status >= 200 && status < 300) {
        void loadCodes();
      } else {
        setCreateErr(typeof body.message === "string" ? body.message : "Couldn’t disable that code.");
      }
    } catch {
      setCreateErr("Couldn’t reach the server — check your connection and try again.");
    } finally {
      setDisablingId(null);
    }
  };

  if (!user) return null;

  return (
    <motion.section
      aria-label="Redeem code"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.27, ease: [0.33, 1, 0.68, 1] }}
      style={cardStyle}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
        <span
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            background: "rgba(36,91,255,.08)",
            color: "var(--blue)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Ticket size={20} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={sectionTitle}>Redeem Code</h2>
          <p style={{ ...sectionText, marginBottom: 0 }}>
            Have a code? Redeem it to unlock credits or rewards.
          </p>
        </div>
      </div>

      <form onSubmit={handleClaim} style={{ marginTop: 18 }}>
        <label htmlFor="redeem-code-input" style={fieldLabel}>
          Code
        </label>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input
            id="redeem-code-input"
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Paste your code"
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            style={{ ...authInputStyle, flex: "1 1 240px", width: "auto", textTransform: "uppercase" }}
          />
          <button
            type="submit"
            disabled={claimBusy || !code.trim()}
            className="btn btn-blue"
            style={{ padding: "12px 22px", fontSize: 14, opacity: claimBusy ? 0.7 : 1 }}
          >
            {claimBusy ? "Claiming…" : "Claim Code"}
          </button>
        </div>
        <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.6, marginTop: 10 }}>
          Friend invitation codes add <strong style={{ fontWeight: 700 }}>20 bonus credits</strong> to
          your account (your friend still earns their 40). Reward codes add what they were created
          with — bonus credits (which never expire) or days of Pro.
        </p>
        {claimOk && (
          <p role="status" style={okStyle}>
            {claimOk}
          </p>
        )}
        {claimErr && (
          <p role="alert" style={errStyle}>
            {claimErr}
          </p>
        )}
      </form>

      {isDeveloper && (
        <div style={{ marginTop: 28, borderTop: "1px solid var(--line)", paddingTop: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                background: "var(--bg-soft)",
                color: "var(--blue)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Gift size={17} />
            </span>
            <h3 className="font-display" style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-0.015em" }}>
              Create Redeem Code
            </h3>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                padding: "4px 10px",
                borderRadius: 999,
                background: "rgba(36,91,255,.10)",
                color: "var(--blue)",
              }}
            >
              Developer
            </span>
          </div>
          <p style={{ ...sectionText, marginTop: 10 }}>
            Create codes that award bonus credits or days of Pro when redeemed above. Leave the code field blank to
            auto-generate a secure one.
          </p>

          <form onSubmit={handleCreate}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                <label htmlFor="redeem-new-code" style={fieldLabel}>
                  Code <span style={{ color: "var(--faint)", fontWeight: 550 }}>(optional)</span>
                </label>
                <input
                  id="redeem-new-code"
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="Leave blank to auto-generate"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={32}
                  style={{ ...authInputStyle, textTransform: "uppercase" }}
                />
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setNewCode(generateCode())}
                style={{ padding: "12px 18px", fontSize: 13.5 }}
              >
                Generate
              </button>
            </div>
            <div
              style={{
                marginTop: 16,
                display: "grid",
                gap: 14,
                gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,170px),1fr))",
              }}
            >
              <div>
                <label htmlFor="redeem-new-reward-type" style={fieldLabel}>
                  Reward type
                </label>
                <select
                  id="redeem-new-reward-type"
                  value={newRewardType}
                  onChange={(e) => setNewRewardType(e.target.value as "credits" | "pro_days")}
                  style={authInputStyle}
                >
                  <option value="credits">Bonus credits</option>
                  <option value="pro_days">Days of Pro</option>
                </select>
              </div>
              {newRewardType === "pro_days" ? (
                <div>
                  <label htmlFor="redeem-new-days" style={fieldLabel}>
                    Pro days awarded
                  </label>
                  <input
                    id="redeem-new-days"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={365}
                    placeholder="e.g. 2"
                    value={newDays}
                    onChange={(e) => setNewDays(e.target.value)}
                    style={authInputStyle}
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="redeem-new-credits" style={fieldLabel}>
                    Credits awarded
                  </label>
                  <input
                    id="redeem-new-credits"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={100000}
                    value={newCredits}
                    onChange={(e) => setNewCredits(e.target.value)}
                    style={authInputStyle}
                  />
                </div>
              )}
              <div>
                <label htmlFor="redeem-new-uses" style={fieldLabel}>
                  Maximum uses
                </label>
                <input
                  id="redeem-new-uses"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000000}
                  value={newMaxUses}
                  onChange={(e) => setNewMaxUses(e.target.value)}
                  style={authInputStyle}
                />
              </div>
              <div>
                <label htmlFor="redeem-new-expiry" style={fieldLabel}>
                  Expiry <span style={{ color: "var(--faint)", fontWeight: 550 }}>(optional)</span>
                </label>
                <input
                  id="redeem-new-expiry"
                  type="datetime-local"
                  value={newExpiry}
                  onChange={(e) => setNewExpiry(e.target.value)}
                  style={authInputStyle}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={createBusy}
              className="btn btn-dark"
              style={{ marginTop: 16, padding: "12px 20px", fontSize: 14, opacity: createBusy ? 0.7 : 1 }}
            >
              {createBusy ? "Creating…" : "Create code"}
            </button>
            {createMsg && (
              <p role="status" style={okStyle}>
                {createMsg}
              </p>
            )}
            {createErr && (
              <p role="alert" style={errStyle}>
                {createErr}
              </p>
            )}
          </form>

          <div style={{ marginTop: 24 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <h4 className="font-display" style={{ fontSize: 14.5, fontWeight: 700, letterSpacing: "-0.01em" }}>
                Your codes
              </h4>
              <button
                type="button"
                onClick={() => void loadCodes()}
                className="btn btn-ghost"
                style={{ padding: "8px 14px", fontSize: 12.5 }}
              >
                <RefreshCw size={13} /> Refresh
              </button>
            </div>

            {codesLoading && (
              <p role="status" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 10, color: "var(--muted)", fontSize: 13.5 }}>
                <Loader2 size={16} style={{ color: "var(--blue)", animation: "spin 1s linear infinite" }} />
                <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                Loading your codes…
              </p>
            )}
            {!codesLoading && codesErr && (
              <p role="alert" style={{ marginTop: 14, fontSize: 13.5, color: "#b3261e", fontWeight: 600 }}>
                {codesErr}
              </p>
            )}
            {!codesLoading && !codesErr && codes && codes.length === 0 && (
              <p style={{ marginTop: 14, fontSize: 13.5, color: "var(--muted)" }}>
                No codes created yet. Create your first one above.
              </p>
            )}
            {!codesLoading &&
              codes?.map((c) => {
                const chip = STATUS_CHIP[c.status];
                return (
                  <div
                    key={c.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "13px 2px",
                      borderTop: "1px solid var(--line)",
                      flexWrap: "wrap",
                    }}
                  >
                    <code
                      style={{
                        fontFamily: "ui-monospace, monospace",
                        fontSize: 13.5,
                        fontWeight: 700,
                        letterSpacing: "0.04em",
                        padding: "6px 11px",
                        borderRadius: 10,
                        border: "1px solid var(--line)",
                        background: "var(--bg-soft)",
                        color: "var(--ink)",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {c.code}
                    </code>
                    <span style={{ fontSize: 12.5, fontWeight: 650, color: "var(--ink-2)" }}>{rewardDescription(c)}</span>
                    <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                      {c.usesCount}/{c.maxUses} used · {c.remainingUses} left
                    </span>
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: "4px 11px",
                        borderRadius: 999,
                        background: chip.bg,
                        color: chip.fg,
                      }}
                    >
                      {chip.label}
                    </span>
                    {c.expiresAt && (
                      <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                        Expires {new Date(c.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                      </span>
                    )}
                    {c.status === "active" && (
                      <button
                        type="button"
                        disabled={disablingId === c.id}
                        onClick={() => void handleDisable(c.id)}
                        className="btn btn-ghost"
                        style={{ marginLeft: "auto", padding: "8px 14px", fontSize: 12.5, opacity: disablingId === c.id ? 0.6 : 1 }}
                      >
                        <Ban size={13} /> {disablingId === c.id ? "Disabling…" : "Disable"}
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </motion.section>
  );
}
