export interface Profile {
  id: string;
  display_name: string | null;
  /** Public unique handle (friends/discovery). Null on legacy rows. */
  username?: string | null;
  referral_code?: string | null;
  avatar_id?: string | null;
  avatar_url?: string | null;
  frame_id?: string | null;
  bio?: string | null;
  website_url?: string | null;
  github_url?: string | null;
  portfolio_url?: string | null;
  twitter_url?: string | null;
  linkedin_url?: string | null;
  cover_url?: string | null;
  cover_preset?: string | null;
  created_at: string;
  updated_at: string;
}

export type HistoryStatus = "completed" | "failed";

export interface FileHistoryRow {
  id: string;
  user_id: string;
  original_filename: string;
  output_filename: string | null;
  tool_type: string;
  input_format: string | null;
  output_format: string | null;
  file_size_before: number;
  file_size_after: number | null;
  status: HistoryStatus;
  created_at: string;
}

export interface HistoryInsert {
  user_id: string;
  original_filename: string;
  output_filename: string | null;
  tool_type: string;
  input_format: string | null;
  output_format: string | null;
  file_size_before: number;
  file_size_after: number | null;
  status: HistoryStatus;
}

export interface HistoryDisplay {
  id: string;
  outputName: string;
  originalName: string;
  toolSlug: string;
  toolTitle: string;
  inputFormat: string | null;
  outputFormat: string | null;
  sizeBefore: number;
  sizeAfter: number | null;
  statusLabel: "Ready" | "Failed";
  dateLabel: string;
  createdAt: string;
  isPdf: boolean;
}
