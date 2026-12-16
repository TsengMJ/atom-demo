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
  /** Per-project Express listen port (Preview /backend proxy). */
  backend_port?: number | null;
  /**
   * A/B quality experiment arm:
   * control | gate | scope | scaffold | process
   */
  ab_variant?: string | null;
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
  /** web | code | cursor | user | system */
  source: string;
  prompt?: string | null;
  path: string;
  /** When true, labeled placeholder / code fallback */
  mock?: boolean;
  created_at: string;
};

/** Hot-bit claimable work unit — this round only section=implement is claimed. */
export type WorkItem = {
  id: string;
  project_id: string;
  run_id: string;
  section: string;
  status: "open" | "claimed" | "done" | "failed" | "cancelled" | "expired";
  claim_owner: string | null;
  fence: number;
  lease_until: string | null;
  attempt_no: number;
  created_at: string;
  updated_at: string;
};

export type ClaimEvent = {
  id: string;
  project_id: string;
  work_item_id: string | null;
  run_id: string | null;
  type: "claimed" | "busy_rejected" | "released" | "invalidated" | "lease_expired" | "fence_rejected";
  fence: number | null;
  detail: string | null;
  created_at: string;
};

/** Soft-steer follow-ups waiting for the current Cursor turn to finish. */
export type SteerQueueItem = {
  id: string;
  project_id: string;
  message_id: string;
  text: string;
  created_at: string;
  status: "pending" | "draining" | "done" | "discarded";
  bound_run_id: string | null;
  bound_turn_kind: string | null;
  /** Client idempotency key for mid-turn enqueue dedupe */
  idempotency_key?: string | null;
};

export type DbFile = {
  projects: Project[];
  runs: Run[];
  chat_messages: ChatMessage[];
  attempts: Attempt[];
  assets: Asset[];
  preview_app_data: { project_id: string; payload_json: string; updated_at: string }[];
  work_items: WorkItem[];
  claim_events: ClaimEvent[];
  steer_queue: SteerQueueItem[];
};

const EMPTY: DbFile = {
  projects: [],
  runs: [],
  chat_messages: [],
  attempts: [],
  assets: [],
  preview_app_data: [],
  work_items: [],
  claim_events: [],
  steer_queue: [],
};

const LOCK_TIMEOUT_MS = 10_000;

function filePath() {
  return path.join(config.dataDir, "relay.json");
}

function lockPath() {
  return path.join(config.dataDir, "relay.json.lock");
}

function sleepSync(ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    /* spin */
  }
}

/** Exclusive lock via O_EXCL lockfile (cross-process). */
function withFileLock<T>(fn: () => T): T {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const lp = lockPath();
  const started = Date.now();
  let fd: number | null = null;
  while (fd == null) {
    try {
      fd = fs.openSync(lp, "wx");
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code !== "EEXIST") throw e;
      if (Date.now() - started > LOCK_TIMEOUT_MS) {
        throw new Error("relay.json lock timeout");
      }
      // Stale lock: if older than timeout, break it
      try {
        const st = fs.statSync(lp);
        if (Date.now() - st.mtimeMs > LOCK_TIMEOUT_MS) {
          fs.unlinkSync(lp);
          continue;
        }
      } catch {
        /* retry */
      }
      sleepSync(5);
    }
  }
  try {
    return fn();
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      /* ignore */
    }
    try {
      fs.unlinkSync(lp);
    } catch {
      /* ignore */
    }
  }
}

export function loadDbUnlocked(): DbFile {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const p = filePath();
  if (!fs.existsSync(p)) {
    saveDbUnlocked(EMPTY);
    return structuredClone(EMPTY);
  }
  return { ...structuredClone(EMPTY), ...JSON.parse(fs.readFileSync(p, "utf8")) };
}

/** Atomic write: temp file + rename. */
export function saveDbUnlocked(db: DbFile) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const p = filePath();
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, p);
}

export function loadDb(): DbFile {
  return withFileLock(() => loadDbUnlocked());
}

export function saveDb(db: DbFile) {
  withFileLock(() => saveDbUnlocked(db));
}

/** Load → mutate → atomic save under exclusive lock (CAS-safe across processes). */
export function withDb<T>(fn: (db: DbFile) => T): T {
  return withFileLock(() => {
    const db = loadDbUnlocked();
    const result = fn(db);
    saveDbUnlocked(db);
    return result;
  });
}
