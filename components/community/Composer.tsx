"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Paperclip, Trash2, Upload, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  COMMUNITY_CATEGORY_SUGGESTIONS, POST_LIMITS, POST_TYPES, POST_VISIBILITIES,
} from "@/lib/community/policy";
import {
  createPost, deletePostAsset, fetchPost, updatePost, uploadPostAsset,
  type Post, type PostAsset,
} from "@/lib/community/client";
import { loadWorkflows, stepLabel, type SavedWorkflow } from "@/lib/workflows/workflow";

const inputStyle = {
  width: "100%",
  padding: "11px 13px",
  borderRadius: 12,
  border: "1px solid var(--line-2)",
  background: "var(--surface)",
  fontSize: 14,
  color: "var(--ink)",
} as const;

const labelStyle = {
  display: "grid",
  gap: 6,
  fontSize: 12.5,
  fontWeight: 650,
  color: "var(--muted)",
} as const;

function AssetManager({ postId }: { postId: string }) {
  const [assets, setAssets] = useState<PostAsset[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const reload = useCallback(async () => {
    try {
      const detail = await fetchPost(postId);
      setAssets(detail.assets);
    } catch {
      /* keep last known list */
    }
  }, [postId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const f of Array.from(files)) {
        await uploadPostAsset(postId, f);
      }
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const remove = async (assetId: string) => {
    try {
      await deletePostAsset(postId, assetId);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t remove that attachment.");
    }
  };

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <p style={{ margin: 0, fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>Attachments</p>
      <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.55 }}>
        Images (up to {Math.round(POST_LIMITS.imageBytesMax / (1024 * 1024))} MB) and files — PDF, ZIP,
        office documents, text (up to {Math.round(POST_LIMITS.fileBytesMax / (1024 * 1024))} MB). Attachments follow
        this post’s visibility and are served through private, expiring links.
      </p>
      {assets.length > 0 && (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 6 }}>
          {assets.map((a) => (
            <li key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <Paperclip size={14} style={{ color: "var(--muted)", flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.filename}</span>
              <span style={{ color: "var(--muted)", fontSize: 12 }}>{Math.max(1, Math.round(a.sizeBytes / 1024))} KB · {a.kind}</span>
              <button type="button" onClick={() => void remove(a.id)} aria-label={`Remove ${a.filename}`} style={{ display: "inline-flex", padding: 6, borderRadius: 8, border: "1px solid var(--line)", background: "var(--surface)", cursor: "pointer", color: "#b42318" }}>
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,application/zip,.docx,.xlsx,.pptx"
          hidden
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => void onFiles(e.target.files)}
        />
        <button type="button" className="btn btn-ghost" style={{ padding: "9px 14px", fontSize: 13 }} disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Upload size={14} />}
          {busy ? "Uploading…" : "Add attachment"}
        </button>
      </div>
      {error && <p role="alert" style={{ margin: 0, fontSize: 12.5, color: "#b3261e" }}>{error}</p>}
    </div>
  );
}

export default function Composer({
  initial,
  onDone,
  onCancel,
}: {
  initial?: Post | null;
  onDone?: (post: Post) => void;
  onCancel?: () => void;
}) {
  const { user } = useAuth();
  const ownerKey = user?.id ?? "guest";
  const [type, setType] = useState(initial?.type ?? "showcase");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [visibility, setVisibility] = useState(initial?.visibility ?? "public");
  const [externalUrl, setExternalUrl] = useState(initial?.externalUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [postId, setPostId] = useState<string | null>(initial?.id ?? null);
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const stagedFileRef = useRef<HTMLInputElement | null>(null);
  const [savedWorkflows, setSavedWorkflows] = useState<SavedWorkflow[]>([]);
  const [pickedWorkflowId, setPickedWorkflowId] = useState<string>("");

  useEffect(() => {
    if (type === "workflow") {
      setSavedWorkflows(loadWorkflows(ownerKey));
    }
  }, [type, ownerKey]);

  const picked = savedWorkflows.find((w) => w.id === pickedWorkflowId) ?? null;

  const submit = async (status: "draft" | "published") => {
    setError(null);
    if (status === "published" && !confirmPublish) {
      setConfirmPublish(true);
      return;
    }
    if (type === "workflow" && !initial?.workflow && !picked) {
      setError("Choose one of your saved workflows to publish, or build one first.");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        type,
        title,
        body: body || null,
        category: category || null,
        visibility,
        externalUrl: externalUrl || null,
        status,
        workflowConfig:
          type === "workflow"
            ? { steps: (picked?.steps ?? (initial?.workflow?.steps as unknown[]) ?? []) as unknown[] }
            : null,
      };
      const res = initial
        ? await updatePost(initial.id, payload)
        : await createPost(payload);
      let post = res.post;
      if (stagedFiles.length > 0) {
        for (const f of stagedFiles) {
          try {
            await uploadPostAsset(post.id, f);
          } catch {
            /* ignore individual upload failure */
          }
        }
        try {
          const refreshed = await fetchPost(post.id);
          post = refreshed.post;
        } catch {
          /* fallback to created post */
        }
        setStagedFiles([]);
      }
      setPostId(post.id);
      setConfirmPublish(false);
      onDone?.(post);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t save this post.");
    } finally {
      setBusy(false);
    }
  };

  const isDraft = !initial || initial.status === "draft";

  return (
    <section aria-label="Post composer" style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 18, padding: "18px 20px", display: "grid", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <h2 className="font-display" style={{ margin: 0, fontSize: 18, fontWeight: 690, flex: 1 }}>
          {initial ? "Edit post" : "Share something useful"}
        </h2>
        {onCancel && (
          <button type="button" onClick={onCancel} aria-label="Close composer" style={{ display: "inline-flex", padding: 7, borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface)", cursor: "pointer", color: "var(--ink-2)" }}>
            <X size={15} />
          </button>
        )}
      </div>

      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))" }}>
        <label style={labelStyle}>
          Post type
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Post type" style={inputStyle}>
            {POST_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </label>
        <label style={labelStyle}>
          Category
          <input value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" placeholder="e.g. Productivity" list="community-categories" style={inputStyle} />
          <datalist id="community-categories">
            {COMMUNITY_CATEGORY_SUGGESTIONS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label style={labelStyle}>
          Who can see it
          <select value={visibility} onChange={(e) => setVisibility(e.target.value)} aria-label="Visibility" style={inputStyle}>
            {POST_VISIBILITIES.map((v) => (
              <option key={v} value={v}>
                {v === "public" ? "Everyone" : v === "followers" ? "My followers" : "Only me"}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label style={labelStyle}>
        Title
        <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Post title" placeholder="A clear, specific title" maxLength={POST_LIMITS.titleMax} style={inputStyle} />
      </label>

      <label style={labelStyle}>
        Details
        <textarea value={body} onChange={(e) => setBody(e.target.value)} aria-label="Post details" rows={5} maxLength={POST_LIMITS.bodyMax} placeholder="What is it, who is it for, and how do you use it?" style={{ ...inputStyle, resize: "vertical" }} />
      </label>

      <label style={labelStyle}>
        External link (optional — your portfolio or resource page)
        <input value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)} aria-label="External link" placeholder="https://…" inputMode="url" style={inputStyle} />
      </label>

      {type === "workflow" && (
        <label style={labelStyle}>
          Publish a saved workflow
          {savedWorkflows.length ? (
            <select value={pickedWorkflowId} onChange={(e) => setPickedWorkflowId(e.target.value)} aria-label="Saved workflow to publish" style={inputStyle}>
              <option value="">Choose a saved workflow…</option>
              {savedWorkflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} — {w.steps.length} step{w.steps.length === 1 ? "" : "s"}: {w.steps.map(stepLabel).join(" → ")}
                </option>
              ))}
            </select>
          ) : (
            <span style={{ fontSize: 13, color: "var(--muted)", fontWeight: 500 }}>
              You don’t have saved workflows yet. Build one in the{" "}
              <Link href="/app/tools/workflow-builder" style={{ color: "var(--blue)", fontWeight: 650 }}>Workflow Builder</Link>{" "}
              and save it, then come back to publish it here. Only the step configuration is shared — never your files.
            </span>
          )}
          {picked && (
            <span style={{ fontSize: 12.5, fontWeight: 500, color: "var(--muted)" }}>
              Steps: {picked.steps.map(stepLabel).join(" → ")}
            </span>
          )}
        </label>
      )}

      {postId && <AssetManager postId={postId} />}
      {!postId && (
        <div style={{ display: "grid", gap: 8 }}>
          <p style={{ margin: 0, fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>Attachments</p>
          <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.55 }}>
            Attach images (PNG, JPEG, WebP, GIF) or files (PDF, ZIP, DOCX, XLSX). Files are uploaded when your post is created.
          </p>
          {stagedFiles.length > 0 && (
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 6 }}>
              {stagedFiles.map((f, i) => (
                <li key={`${f.name}-${i}`} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  <Paperclip size={14} style={{ color: "var(--muted)", flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{f.name}</span>
                  <span style={{ color: "var(--muted)", fontSize: 12 }}>{Math.max(1, Math.round(f.size / 1024))} KB</span>
                  <button
                    type="button"
                    onClick={() => setStagedFiles((prev) => prev.filter((_, idx) => idx !== i))}
                    aria-label={`Remove ${f.name}`}
                    style={{ display: "inline-flex", padding: 6, borderRadius: 8, border: "1px solid var(--line)", background: "var(--surface)", cursor: "pointer", color: "#b42318" }}
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div>
            <input
              ref={stagedFileRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,application/zip,.docx,.xlsx,.pptx"
              hidden
              aria-hidden="true"
              tabIndex={-1}
              onChange={(e) => {
                if (e.target.files) {
                  const newFiles = Array.from(e.target.files);
                  setStagedFiles((prev) => [...prev, ...newFiles].slice(0, 6));
                }
                if (stagedFileRef.current) stagedFileRef.current.value = "";
              }}
            />
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: "9px 14px", fontSize: 13 }}
              disabled={busy || stagedFiles.length >= 6}
              onClick={() => stagedFileRef.current?.click()}
            >
              <Upload size={14} /> Add attachments ({stagedFiles.length}/6)
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" style={{ margin: 0, fontSize: 13, color: "#b3261e", lineHeight: 1.55 }}>{error}</p>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" className="btn btn-ghost" style={{ padding: "10px 15px", fontSize: 13.5 }} disabled={busy} onClick={() => void submit("draft")}>
          {busy ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={14} />}
          {initial && initial.status === "published" ? "Save changes" : "Save draft"}
        </button>
        {isDraft ? (
          <button type="button" className="btn btn-blue" style={{ padding: "10px 17px", fontSize: 13.5 }} disabled={busy} onClick={() => void submit("published")}>
            {busy ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : null}
            {confirmPublish ? "Tap again to publish" : "Publish post"}
          </button>
        ) : (
          <span style={{ fontSize: 12.5, color: "var(--muted)" }}>Published · use “Move to drafts” on the post page to unpublish.</span>
        )}
        <span style={{ fontSize: 12, color: "var(--faint)", marginLeft: "auto" }}>
          Publishing is always your explicit choice — processed files are never posted automatically.
        </span>
      </div>
    </section>
  );
}
