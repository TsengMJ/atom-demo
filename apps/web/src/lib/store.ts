import fs from "node:fs";
import path from "node:path";
import { config } from "./config";

export type Project = {
  id: string;
  title: string;
  idea: string;
  status: string;
  share_token: string;
  workspace_path: string;
  /** Browser visitor cookie id — filters dashboard "my projects" */
  owner_visitor_id?: string | null;
  /** Cursor Agent CLI chat/session id bound to this project */
  cursor_chat_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type Run = {
  id: string;
  project_id: string;
  trigger: string;
  status: string;
  idempotency_key: string;
  current_stage: string;
  error_summary?: string;
  created_at: string;
  finished_at?: string;
};

export type ChatMessage = {
  id: string;
  project_id: string;
  run_id?: string | null;
  role: string;
  body: string;
  activity_json?: string | null;
  created_at: string;
};

export type Attempt = {
  id: string;
  run_id: string;
  attempt_no: number;
  status: string;
  error_class?: string;
  started_at: string;
  finished_at?: string;
  heartbeat_at?: string;
};

export type Asset = {
  id: string;
  project_id: string;
  filename: string;
  media_type: string;
  /** higgsfield | huggingface | cursor | user | system */
  source: string;
  prompt?: string | null;
  path: string;
  /** When true, must be labeled mock/fallback — never claim Higgsfield success */
  mock?: boolean;
  created_at: string;
};

type DbFile = {
  projects: Project[];
  runs: Run[];
  chat_messages: ChatMessage[];
  attempts: Attempt[];
  assets: Asset[];
  preview_app_data: { project_id: string; payload_json: string; updated_at: string }[];
};

const EMPTY: DbFile = {
  projects: [],
  runs: [],
  chat_messages: [],
  attempts: [],
  assets: [],
  preview_app_data: [],
};

function filePath() {
  return path.join(config.dataDir, "relay.json");
}

export function loadDb(): DbFile {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const p = filePath();
  if (!fs.existsSync(p)) {
    saveDb(EMPTY);
    return structuredClone(EMPTY);
  }
  return { ...structuredClone(EMPTY), ...JSON.parse(fs.readFileSync(p, "utf8")) };
}

export function saveDb(db: DbFile) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(filePath(), JSON.stringify(db, null, 2));
}

export function withDb<T>(fn: (db: DbFile) => T): T {
  const db = loadDb();
  const result = fn(db);
  saveDb(db);
  return result;
}
