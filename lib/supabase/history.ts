import type { SupabaseClient } from "@supabase/supabase-js";
import type { FileHistoryRow, HistoryDisplay, HistoryInsert } from "./types";
import { toolBySlug, formatBytes } from "../tools";

/** Processing metadata recorded after a successful browser-local operation.
 *  Filenames + formats + sizes ONLY — never file contents. */
export interface RecordMeta {
  tool_type: string;
  original_filename: string;
  output_filename: string | null;
  input_format: string | null;
  output_format: string | null;
  file_size_before: number;
  file_size_after: number | null;
}

/** Pure builder (unit-testable). Sanitises sizes to non-negative integers. */
export function buildHistoryInsert(userId: string, meta: RecordMeta): HistoryInsert {
  const clean = (n: number | null) =>
    n === null || !Number.isFinite(n) ? null : Math.max(0, Math.round(n));
  return {
    user_id: userId,
    original_filename: meta.original_filename.slice(0, 255),
    output_filename: meta.output_filename ? meta.output_filename.slice(0, 255) : null,
    tool_type: meta.tool_type,
    input_format: meta.input_format,
    output_format: meta.output_format,
    file_size_before: clean(meta.file_size_before) ?? 0,
    file_size_after: clean(meta.file_size_after),
    status: "completed",
  };
}

export function formatHistoryDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  }) +
    ", " +
    d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

/** Pure row → dashboard display mapping (unit-testable). */
export function mapHistoryRow(row: FileHistoryRow): HistoryDisplay {
  const tool = toolBySlug(row.tool_type);
  return {
    id: row.id,
    outputName: row.output_filename || row.original_filename,
    originalName: row.original_filename,
    toolSlug: row.tool_type,
    toolTitle: tool.title,
    inputFormat: row.input_format,
    outputFormat: row.output_format,
    sizeBefore: row.file_size_before,
    sizeAfter: row.file_size_after,
    statusLabel: row.status === "completed" ? "Ready" : "Failed",
    dateLabel: formatHistoryDate(row.created_at),
    createdAt: row.created_at,
    isPdf: row.tool_type.startsWith("pdf-"),
  };
}

export function sizeSummary(row: Pick<FileHistoryRow, "file_size_before" | "file_size_after" | "output_format">): string {
  const fmt = row.output_format ? row.output_format.toUpperCase() : "";
  const after = row.file_size_after != null ? formatBytes(row.file_size_after) : "";
  return [fmt, after].filter(Boolean).join(" · ");
}

/** Record a successful operation. Never throws — history must never block
 *  or invalidate a completed download. Returns whether it saved. */
export async function recordProcessingHistory(
  client: SupabaseClient | null,
  userId: string | undefined,
  meta: RecordMeta
): Promise<boolean> {
  if (!client || !userId) return false;
  try {
    const { error } = await client
      .from("file_history")
      .insert(buildHistoryInsert(userId, meta));
    return !error;
  } catch {
    return false;
  }
}

export async function fetchUserHistory(
  client: SupabaseClient,
  userId: string,
  limit = 8
): Promise<FileHistoryRow[]> {
  const { data, error } = await client
    .from("file_history")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as FileHistoryRow[];
}

export async function deleteHistoryRecord(
  client: SupabaseClient,
  id: string
): Promise<void> {
  const { error } = await client.from("file_history").delete().eq("id", id);
  if (error) throw error;
}

export async function clearUserHistory(
  client: SupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await client
    .from("file_history")
    .delete()
    .eq("user_id", userId);
  if (error) throw error;
}
