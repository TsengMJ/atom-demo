import fs from "node:fs";
import path from "node:path";
import { config } from "./config";

type Table = Record<string, unknown>[];

type Store = {
  projects: Table;
  runs: Table;
  stage_events: Table;
  chat_messages: Table;
  attempts: Table;
  artifacts: Table;
  assets: Table;
  preview_app_data: Table;
};

const EMPTY: Store = {
  projects: [],
  runs: [],
  stage_events: [],
  chat_messages: [],
  attempts: [],
  artifacts: [],
  assets: [],
  preview_app_data: [],
};

function storePath() {
  return path.join(config.dataDir, "relay.json");
}

function readStore(): Store {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const p = storePath();
  if (!fs.existsSync(p)) {
    fs.writeFileSync(p, JSON.stringify(EMPTY, null, 2));
    return structuredClone(EMPTY);
  }
  return { ...structuredClone(EMPTY), ...JSON.parse(fs.readFileSync(p, "utf8")) };
}

function writeStore(store: Store) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(storePath(), JSON.stringify(store, null, 2));
}

/** Minimal SQL-ish facade used by projects.ts */
export function getDb() {
  return {
    prepare(sql: string) {
      const s = sql.replace(/\s+/g, " ").trim();
      return {
        all(...params: unknown[]) {
          const store = readStore();
          if (s.startsWith("SELECT * FROM projects ORDER BY updated_at DESC")) {
            return [...store.projects].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
          }
          if (s.startsWith("SELECT * FROM chat_messages WHERE project_id = ?")) {
            return store.chat_messages
              .filter((m) => m.project_id === params[0])
              .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
          }
          if (s.startsWith("SELECT * FROM assets WHERE project_id = ? AND media_type = ?")) {
            return store.assets
              .filter((a) => a.project_id === params[0] && a.media_type === params[1])
              .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
          }
          if (s.startsWith("SELECT * FROM assets WHERE project_id = ?")) {
            return store.assets
              .filter((a) => a.project_id === params[0])
              .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
          }
          return [];
        },
        get(...params: unknown[]) {
          const store = readStore();
          if (s.startsWith("SELECT * FROM projects WHERE id = ?")) {
            return store.projects.find((p) => p.id === params[0]);
          }
          if (s.startsWith("SELECT * FROM projects WHERE share_token = ?")) {
            return store.projects.find((p) => p.share_token === params[0]);
          }
          if (s.startsWith("SELECT * FROM preview_app_data WHERE project_id = ?")) {
            return store.preview_app_data.find((p) => p.project_id === params[0]);
          }
          if (s.includes("FROM runs WHERE project_id = ? AND status IN")) {
            const statuses = s.includes("awaiting_confirm")
              ? s.match(/'([^']+)'/g)?.map((x) => x.slice(1, -1)) || []
              : [];
            return store.runs.find((r) => r.project_id === params[0] && statuses.includes(String(r.status)));
          }
          if (s.startsWith("SELECT * FROM runs WHERE project_id = ? AND status = 'awaiting_confirm'")) {
            return [...store.runs]
              .filter((r) => r.project_id === params[0] && r.status === "awaiting_confirm")
              .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
          }
          if (s.startsWith("SELECT * FROM runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1")) {
            return [...store.runs]
              .filter((r) => r.project_id === params[0])
              .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
          }
          if (s.startsWith("SELECT id FROM runs WHERE project_id = ? AND status IN")) {
            const statuses = s.match(/'([^']+)'/g)?.map((x) => x.slice(1, -1)) || [];
            return store.runs.find((r) => r.project_id === params[0] && statuses.includes(String(r.status)));
          }
          return undefined;
        },
        run(...params: unknown[]) {
          const store = readStore();
          if (s.startsWith("INSERT INTO projects")) {
            const row = params[0] as Record<string, unknown>;
            // named params via object when using .run(row) with @keys — better-sqlite3 style
            if (row && typeof row === "object" && "id" in row) {
              store.projects.push(row);
            }
            writeStore(store);
            return { changes: 1 };
          }
          // Support both object and positional — projects.ts uses object for insert project
          if (params.length === 1 && typeof params[0] === "object" && params[0] && "id" in (params[0] as object)) {
            // already handled above for projects; fallthrough
          }

          // Positional inserts/updates used throughout projects.ts
          if (s.startsWith("INSERT INTO runs")) {
            const [id, project_id, trigger, status, idempotency_key, current_stage, created_at] = params;
            // SQL has status literal 'awaiting_confirm' in some calls — check actual SQL
            if (s.includes("'awaiting_confirm'")) {
              store.runs.push({
                id,
                project_id,
                trigger,
                status: "awaiting_confirm",
                idempotency_key: status,
                current_stage: idempotency_key,
                created_at: current_stage,
              });
            } else {
              store.runs.push({
                id,
                project_id,
                trigger,
                status,
                idempotency_key,
                current_stage,
                created_at,
              });
            }
            // Fix: look at actual call sites
            writeStore(store);
            return { changes: 1 };
          }

          applyMutation(store, s, params);
          writeStore(store);
          return { changes: 1 };
        },
      };
    },
  };
}

function applyMutation(store: Store, s: string, params: unknown[]) {
  if (s.startsWith("INSERT INTO projects")) {
    const row = params[0] as Record<string, unknown>;
    store.projects.push({ ...row });
    return;
  }
  if (s.startsWith("UPDATE projects SET")) {
    const row = params[0] as Record<string, unknown>;
    const i = store.projects.findIndex((p) => p.id === row.id);
    if (i >= 0) store.projects[i] = { ...store.projects[i], ...row };
    return;
  }
  if (s.startsWith("INSERT INTO runs")) {
    // postMessage: runId, projectId, trigger, key, now  with SQL embedding status awaiting_confirm
    // confirmRun updates separately
    // From startDecomposeRun:
    // .run(runId, projectId, trigger, key, now())
    // SQL: INSERT INTO runs (id, project_id, trigger, status, idempotency_key, current_stage, created_at)
    // VALUES (?, ?, ?, 'awaiting_confirm', ?, 'decompose', ?)
    if (s.includes("'awaiting_confirm'")) {
      const [id, project_id, trigger, idempotency_key, created_at] = params;
      store.runs.push({
        id,
        project_id,
        trigger,
        status: "awaiting_confirm",
        idempotency_key,
        current_stage: "decompose",
        created_at,
      });
      return;
    }
    const [id, project_id, trigger, status, idempotency_key, current_stage, created_at] = params;
    store.runs.push({ id, project_id, trigger, status, idempotency_key, current_stage, created_at });
    return;
  }
  if (s.startsWith("UPDATE runs SET status='running'")) {
    const [id] = params;
    const r = store.runs.find((x) => x.id === id);
    if (r) {
      r.status = "running";
      r.current_stage = "implement";
    }
    return;
  }
  if (s.startsWith("UPDATE runs SET status='succeeded'")) {
    const [finished_at, id] = params;
    const r = store.runs.find((x) => x.id === id);
    if (r) {
      r.status = "succeeded";
      r.current_stage = "done";
      r.finished_at = finished_at;
    }
    return;
  }
  if (s.startsWith("UPDATE runs SET status='failed'")) {
    const [error_summary, finished_at, id] = params;
    const r = store.runs.find((x) => x.id === id);
    if (r) {
      r.status = "failed";
      r.error_summary = error_summary;
      r.finished_at = finished_at;
    }
    return;
  }
  if (s.startsWith("UPDATE runs SET status='cancelled'")) {
    const [finished_at, id] = params;
    const r = store.runs.find((x) => x.id === id);
    if (r) {
      r.status = "cancelled";
      r.finished_at = finished_at;
    }
    return;
  }
  if (s.startsWith("INSERT INTO chat_messages")) {
    const [id, project_id, run_id, role, body, activity_json, created_at] = params;
    store.chat_messages.push({ id, project_id, run_id, role, body, activity_json, created_at });
    return;
  }
  if (s.startsWith("INSERT INTO attempts")) {
    const [id, run_id, attempt_no, status, started_at, heartbeat_at] = params;
    store.attempts.push({ id, run_id, attempt_no, status, started_at, heartbeat_at });
    return;
  }
  if (s.startsWith("UPDATE attempts SET status=?") && s.includes("error_class")) {
    const [status, error_class, finished_at, run_id, attempt_no] = params;
    const a = store.attempts.find((x) => x.run_id === run_id && x.attempt_no === attempt_no);
    if (a) {
      a.status = status;
      a.error_class = error_class;
      a.finished_at = finished_at;
    }
    return;
  }
  if (s.startsWith("UPDATE attempts SET status='succeeded'")) {
    const [finished_at, run_id, attempt_no] = params;
    const a = store.attempts.find((x) => x.run_id === run_id && Number(x.attempt_no) === Number(attempt_no));
    if (a) {
      a.status = "succeeded";
      a.finished_at = finished_at;
    }
    return;
  }
  if (s.startsWith("UPDATE attempts SET heartbeat_at=?")) {
    const [heartbeat_at, run_id] = params;
    for (const a of store.attempts) {
      if (a.run_id === run_id && a.status === "running") a.heartbeat_at = heartbeat_at;
    }
    return;
  }
  if (s.startsWith("INSERT INTO preview_app_data") || s.includes("ON CONFLICT(project_id)")) {
    const [project_id, payload_json, updated_at] = params;
    const i = store.preview_app_data.findIndex((p) => p.project_id === project_id);
    const row = { project_id, payload_json, updated_at };
    if (i >= 0) store.preview_app_data[i] = row;
    else store.preview_app_data.push(row);
    return;
  }
  if (s.startsWith("INSERT INTO assets")) {
    const [id, project_id, filename, media_type, source, prompt, path, created_at] = params;
    const i = store.assets.findIndex((a) => a.project_id === project_id && a.filename === filename);
    const row = { id, project_id, filename, media_type, source, prompt, path, created_at };
    if (i >= 0) store.assets[i] = row;
    else store.assets.push(row);
    return;
  }
}
