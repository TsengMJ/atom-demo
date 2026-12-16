import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { ulid } from "ulid";
import { config } from "./config";
import { publish } from "./sse";
import { buildScopeFromIdea, mikeDecomposeMessage, mockImplementWorkspace } from "@relay/harness";
import { runWithRetry, type RunnerEvent } from "@relay/cursor-runner";
import { generateImage } from "@relay/asset-gen";
import { loadDb, withDb, type Project, type ChatMessage, type Asset } from "./store";
import { assertInsideWorkspace, safeBasename } from "./paths";

export type ProjectRow = Project;

/** Visitor-safe project DTO (no absolute paths). */
export type PublicProject = Omit<Project, "workspace_path">;

export type PublicAsset = Omit<Asset, "path"> & { relativePath: string };

/** In-process abort registry for active implement runs */
const runAbortControllers = new Map<string, AbortController>();

function now() {
  return new Date().toISOString();
}

export function toPublicProject(p: Project): PublicProject {
  const { workspace_path: _, ...rest } = p;
  return rest;
}

export function toPublicAsset(a: Asset): PublicAsset {
  const { path: abs, ...rest } = a;
  const project = getProject(a.project_id);
  let relativePath = a.filename;
  if (project) {
    const base = path.resolve(project.workspace_path);
    const full = path.resolve(abs);
    if (full.startsWith(base + path.sep)) {
      relativePath = full.slice(base.length + 1).replace(/\\/g, "/");
    }
  }
  return { ...rest, relativePath };
}

export function listProjects(visitorId?: string | null): PublicProject[] {
  return [...loadDb().projects]
    .filter((p) => (visitorId ? p.owner_visitor_id === visitorId : true))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map(toPublicProject);
}

export function getProject(id: string): ProjectRow | undefined {
  return loadDb().projects.find((p) => p.id === id);
}

export function getPublicProject(id: string): PublicProject | undefined {
  const p = getProject(id);
  return p ? toPublicProject(p) : undefined;
}

export function getProjectByShare(token: string): ProjectRow | undefined {
  return loadDb().projects.find((p) => p.share_token === token);
}

function hasSuccessfulPreview(projectId: string): boolean {
  const row = loadDb().preview_app_data.find((p) => p.project_id === projectId);
  if (!row) return false;
  try {
    const data = JSON.parse(row.payload_json);
    return Array.isArray(data.todos) ? data.todos.length > 0 : Object.keys(data).length > 0;
  } catch {
    return false;
  }
}

export function createProject(title = "", visitorId?: string | null): ProjectRow {
  return withDb((db) => {
    const id = ulid();
    const ts = now();
    const workspace_path = path.join(config.workspacesRoot, id);
    fs.mkdirSync(path.join(workspace_path, "assets"), { recursive: true });
    fs.mkdirSync(path.join(workspace_path, "frontend", "src"), { recursive: true });
    const row: Project = {
      id,
      title: title || "Untitled",
      idea: "",
      status: "draft",
      share_token: ulid().toLowerCase(),
      workspace_path,
      owner_visitor_id: visitorId || null,
      created_at: ts,
      updated_at: ts,
    };
    db.projects.push(row);
    return row;
  });
}

export function listMessages(projectId: string): ChatMessage[] {
  return loadDb()
    .chat_messages.filter((m) => m.project_id === projectId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function listAssets(projectId: string, type = "all"): PublicAsset[] {
  return loadDb()
    .assets.filter((a) => a.project_id === projectId && (type === "all" || a.media_type === type))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(toPublicAsset);
}

export function getPreviewData(projectId: string) {
  const row = loadDb().preview_app_data.find((p) => p.project_id === projectId);
  return row ? JSON.parse(row.payload_json) : { todos: [] };
}

export function setPreviewData(projectId: string, payload: unknown) {
  withDb((db) => {
    const ts = now();
    const i = db.preview_app_data.findIndex((p) => p.project_id === projectId);
    const row = { project_id: projectId, payload_json: JSON.stringify(payload), updated_at: ts };
    if (i >= 0) db.preview_app_data[i] = row;
    else db.preview_app_data.push(row);
  });
  publish(projectId, "preview", { rev: Date.now() });
}

function insertMessage(projectId: string, role: string, body: string, activity?: unknown, runId?: string) {
  const id = ulid();
  withDb((db) => {
    db.chat_messages.push({
      id,
      project_id: projectId,
      run_id: runId ?? null,
      role,
      body,
      activity_json: activity ? JSON.stringify(activity) : null,
      created_at: now(),
    });
  });
  publish(projectId, "message", { id, role, body, activity });
  return id;
}

function updateProject(id: string, patch: Partial<Project>) {
  withDb((db) => {
    const i = db.projects.findIndex((p) => p.id === id);
    if (i < 0) return;
    db.projects[i] = { ...db.projects[i], ...patch, updated_at: now() };
  });
}

export function postMessage(projectId: string, text: string, idempotencyKey?: string) {
  const project = getProject(projectId);
  if (!project) throw Object.assign(new Error("not_found"), { code: "not_found" });
  const trimmed = text.trim();
  if (trimmed.length < 8) throw Object.assign(new Error("Idea too short"), { code: "validation_error" });

  const trigger: "initial" | "iterate" = project.idea ? "iterate" : "initial";
  const key =
    idempotencyKey?.trim() ||
    `msg:${createHash("sha256").update(`${projectId}|${trigger}|${trimmed}`).digest("hex").slice(0, 24)}`;

  const claimed = withDb((db) => {
    const existing = db.runs.find((r) => r.project_id === projectId && r.idempotency_key === key);
    if (existing) {
      return { kind: "replay" as const, runId: existing.id, status: existing.status };
    }
    const active = db.runs.find(
      (r) => r.project_id === projectId && ["queued", "running", "awaiting_confirm"].includes(r.status)
    );
    const revising = active?.status === "awaiting_confirm";
    if (revising && active) {
      // Revise before confirm: supersede gate and re-decompose
      active.status = "cancelled";
      active.finished_at = now();
      active.error_summary = "superseded_by_revise";
    } else if (active) {
      throw Object.assign(new Error("A run is already in progress"), { code: "busy" });
    }
    const runId = ulid();
    const p = db.projects.find((x) => x.id === projectId)!;
    // First idea, supersede-confirm, or post-Revise draft → update idea text
    if (!p.idea || revising || p.status === "draft") {
      p.idea = trimmed;
      p.title = trimmed.slice(0, 32);
    }
    p.status = "awaiting_confirm";
    p.updated_at = now();
    const effectiveTrigger = revising ? "initial" : trigger;
    db.runs.push({
      id: runId,
      project_id: projectId,
      trigger: effectiveTrigger,
      status: "awaiting_confirm",
      idempotency_key: key,
      current_stage: "decompose",
      created_at: now(),
    });
    db.chat_messages.push({
      id: ulid(),
      project_id: projectId,
      run_id: runId,
      role: "user",
      body: trimmed,
      activity_json: null,
      created_at: now(),
    });
    return { kind: "new" as const, runId };
  });

  if (claimed.kind === "replay") {
    const scope = buildScopeFromIdea(trimmed);
    return {
      runId: claimed.runId,
      awaitingConfirm: claimed.status === "awaiting_confirm",
      scope,
      replay: true,
    };
  }

  publish(projectId, "message", { role: "user", body: trimmed });
  return finishDecompose(projectId, claimed.runId, trimmed);
}

function finishDecompose(projectId: string, runId: string, idea: string) {
  const project = getProject(projectId)!;
  const scope = buildScopeFromIdea(idea);
  fs.writeFileSync(
    path.join(project.workspace_path, "scope.md"),
    `# Scope\n\n## Build\n${scope.build.map((b) => `- ${b}`).join("\n")}\n\n## Skip\n${scope.skip.map((b) => `- ${b}`).join("\n")}\n`
  );

  const mike = mikeDecomposeMessage(scope);
  insertMessage(projectId, "mike", mike.body, { steps: mike.activity, processed: mike.activity.length }, runId);
  publish(projectId, "run_status", { runId, status: "awaiting_confirm", stage: "confirm" });
  publish(projectId, "stage", { runId, stage: "confirm", persona: "mike" });
  return { runId, awaitingConfirm: true, scope };
}

function startDecomposeRun(
  projectId: string,
  idea: string,
  trigger: "initial" | "iterate" | "manual_retry",
  idempotencyKey?: string
) {
  const key =
    idempotencyKey?.trim() ||
    `${trigger}:${createHash("sha256").update(`${projectId}|${idea}|${trigger}`).digest("hex").slice(0, 24)}`;

  const claimed = withDb((db) => {
    const existing = db.runs.find((r) => r.project_id === projectId && r.idempotency_key === key);
    if (existing) return { kind: "replay" as const, runId: existing.id };
    const active = db.runs.find(
      (r) => r.project_id === projectId && ["queued", "running", "awaiting_confirm"].includes(r.status)
    );
    if (active) throw Object.assign(new Error("A run is already in progress"), { code: "busy" });
    const runId = ulid();
    const p = db.projects.find((x) => x.id === projectId);
    if (p) {
      p.status = "awaiting_confirm";
      p.updated_at = now();
    }
    db.runs.push({
      id: runId,
      project_id: projectId,
      trigger,
      status: "awaiting_confirm",
      idempotency_key: key,
      current_stage: "decompose",
      created_at: now(),
    });
    return { kind: "new" as const, runId };
  });

  if (claimed.kind === "replay") {
    return { runId: claimed.runId, awaitingConfirm: true, scope: buildScopeFromIdea(idea), replay: true };
  }
  return finishDecompose(projectId, claimed.runId, idea);
}

/** Close confirm gate so the visitor can edit the idea (US1 revise). */
export function reviseAwaitingConfirm(projectId: string) {
  const result = withDb((db) => {
    const run = [...db.runs]
      .filter((r) => r.project_id === projectId && r.status === "awaiting_confirm")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!run) return { ok: false as const };
    run.status = "cancelled";
    run.finished_at = now();
    run.error_summary = "revised";
    const p = db.projects.find((x) => x.id === projectId);
    if (p) {
      p.status = "draft";
      p.updated_at = now();
    }
    return { ok: true as const, runId: run.id };
  });
  if (result.ok) {
    insertMessage(projectId, "system", "已退回修正。請再說明構想或調整範圍後送出。");
    publish(projectId, "run_status", { runId: result.runId, status: "cancelled", reason: "revised" });
  }
  return result;
}

export function confirmRun(projectId: string) {
  const runId = withDb((db) => {
    const run = [...db.runs]
      .filter((r) => r.project_id === projectId && r.status === "awaiting_confirm")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!run) return null;
    run.status = "running";
    run.current_stage = "implement";
    const p = db.projects.find((x) => x.id === projectId);
    if (p) {
      p.status = "running";
      p.updated_at = now();
    }
    return run.id;
  });
  if (!runId) throw new Error("no_awaiting_confirm");

  publish(projectId, "run_status", { runId, status: "running", stage: "implement" });
  void implementWithCursor(projectId, runId);
  return { runId };
}

function isRunCancelled(runId: string): boolean {
  const run = loadDb().runs.find((r) => r.id === runId);
  return run?.status === "cancelled";
}

async function implementWithCursor(projectId: string, runId: string) {
  const project = getProject(projectId)!;
  const ac = new AbortController();
  runAbortControllers.set(runId, ac);

  insertMessage(projectId, "alex", "開始實現。我會透過 Cursor 寫入程式，並用 Hugging Face 工具產生 icon。", {
    steps: [{ text: "準備 workspace 與 AGENTS.md 規則。" }],
    processed: 1,
  }, runId);

  const mockAttempt = async (
    input: { attemptNo: number },
    onEvent: (e: RunnerEvent) => void,
    signal: AbortSignal
  ) => {
    onEvent({ type: "log", line: "mock cursor starting…" });
    onEvent({ type: "heartbeat", at: new Date().toISOString(), source: "stdout" });

    if (signal.aborted || isRunCancelled(runId)) {
      return { ok: false as const, errorClass: "unknown" as const, message: "cancelled", retryable: false };
    }

    if (config.mockFailFirst && input.attemptNo === 1) {
      await sleep(300, signal);
      if (signal.aborted) {
        return { ok: false as const, errorClass: "unknown" as const, message: "cancelled", retryable: false };
      }
      return {
        ok: false as const,
        errorClass: "network" as const,
        message: "Simulated network failure talking to Cursor API",
        retryable: true,
      };
    }

    const { files } = mockImplementWorkspace({
      workspacePath: project.workspace_path,
      idea: project.idea,
      projectId,
    });
    for (const [rel, content] of Object.entries(files)) {
      if (signal.aborted || isRunCancelled(runId)) {
        return { ok: false as const, errorClass: "unknown" as const, message: "cancelled", retryable: false };
      }
      const full = assertInsideWorkspace(project.workspace_path, path.join(project.workspace_path, rel));
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
      onEvent({ type: "log", line: `wrote ${rel}` });
      onEvent({ type: "heartbeat", at: new Date().toISOString(), source: "fs" });
      await sleep(150, signal);
    }

    if (signal.aborted || isRunCancelled(runId)) {
      return { ok: false as const, errorClass: "unknown" as const, message: "cancelled", retryable: false };
    }

    const assetPath = assertInsideWorkspace(
      project.workspace_path,
      path.join(project.workspace_path, "assets", "icon.png")
    );
    const gen = await generateImage({
      prompt: `App icon for: ${project.idea.slice(0, 80)}, flat minimal gray`,
      outPath: assetPath,
      model: config.hfImageModel,
      token: config.hfToken,
      mock: config.mockHf,
    });
    if (gen.ok) {
      registerAsset(projectId, "icon.png", "image", gen.mock ? "system" : "huggingface", assetPath, "app icon");
      onEvent({ type: "log", line: `asset icon.png (${gen.mock ? "mock" : "hf"})` });
    } else {
      onEvent({ type: "log", line: `asset failed: ${gen.message}` });
    }

    if (!hasSuccessfulPreview(projectId)) {
      setPreviewData(projectId, {
        todos: [
          { id: "1", title: "寫筆試說明", done: true },
          { id: "2", title: "部署到 Mac Mini", done: false },
          { id: "3", title: "準備評審連結", done: false },
        ],
        title: project.title || "團隊待辦",
      });
    }
    writePreviewHtml(getProject(projectId)!);
    await sleep(150, signal);
    if (signal.aborted || isRunCancelled(runId)) {
      return { ok: false as const, errorClass: "unknown" as const, message: "cancelled", retryable: false };
    }
    return { ok: true as const };
  };

  const onEvent = (e: RunnerEvent) => {
    if (e.type === "attempt_started") {
      withDb((db) => {
        db.attempts.push({
          id: ulid(),
          run_id: runId,
          attempt_no: e.attemptNo,
          status: "running",
          started_at: now(),
          heartbeat_at: now(),
        });
      });
      publish(projectId, "attempt", e);
      insertMessage(
        projectId,
        "alex",
        e.attemptNo > 1 ? `偵測到問題，自動重試 #${e.attemptNo}…` : "呼叫 Cursor 實現中…",
        {
          steps: [
            {
              text: e.attemptNo > 1 ? `自動重試 Attempt ${e.attemptNo}` : "Run command via Cursor runner",
              action: { label: "Run command in Terminal", more: 2 },
            },
          ],
          processed: 1,
        },
        runId
      );
    } else if (e.type === "attempt_failed") {
      withDb((db) => {
        const a = db.attempts.find((x) => x.run_id === runId && x.attempt_no === e.attemptNo);
        if (a) {
          a.status = e.retryable ? "failed_retryable" : "failed_final";
          a.error_class = e.errorClass;
          a.finished_at = now();
        }
      });
      publish(projectId, "attempt", e);
    } else if (e.type === "attempt_succeeded") {
      withDb((db) => {
        const a = db.attempts.find((x) => x.run_id === runId && x.attempt_no === e.attemptNo);
        if (a) {
          a.status = "succeeded";
          a.finished_at = now();
        }
      });
      publish(projectId, "attempt", e);
    } else if (e.type === "heartbeat") {
      withDb((db) => {
        for (const a of db.attempts) {
          if (a.run_id === runId && a.status === "running") a.heartbeat_at = e.at;
        }
      });
      publish(projectId, "attempt", e);
    } else {
      publish(projectId, "activity", e);
    }
  };

  try {
    const result = await runWithRetry(
      {
        runId,
        projectId,
        workspacePath: project.workspace_path,
        prompt: `Implement the app for: ${project.idea}`,
        heartbeatTimeoutMs: config.heartbeatTimeoutMs,
        hardTimeoutMs: config.hardTimeoutMs,
      },
      onEvent,
      {
        maxAttempts: config.maxAttempts,
        backoffMs: [400, 800, 1200],
        signal: ac.signal,
        executeAttempt: config.mockCursor ? (input, ev, signal) => mockAttempt(input, ev, signal) : undefined,
      }
    );

    if (isRunCancelled(runId) || (!result.ok && result.message === "cancelled")) {
      insertMessage(projectId, "system", "已取消執行。先前可用預覽已保留（若有）。", undefined, runId);
      publish(projectId, "run_status", { runId, status: "cancelled" });
      return;
    }

    if (result.ok) {
      withDb((db) => {
        const r = db.runs.find((x) => x.id === runId);
        if (!r || r.status === "cancelled") return;
        r.status = "succeeded";
        r.current_stage = "done";
        r.finished_at = now();
      });
      if (isRunCancelled(runId)) return;
      updateProject(projectId, { status: "ready" });
      insertMessage(projectId, "alex", "實現完成。右側 Preview 可操作；Code／Assets 可檢視。", {
        steps: [{ text: "檢查預覽互動與持久化。", action: { label: "Read file store.ts", more: 1 } }],
        processed: 3,
        version: "Version 1 · MVP",
      }, runId);
      publish(projectId, "run_status", { runId, status: "succeeded", stage: "done" });
      publish(projectId, "preview", { rev: Date.now() });
    } else {
      withDb((db) => {
        const r = db.runs.find((x) => x.id === runId);
        if (!r || r.status === "cancelled") return;
        r.status = "failed";
        r.error_summary = result.message;
        r.finished_at = now();
      });
      if (isRunCancelled(runId)) return;
      updateProject(projectId, { status: "failed" });
      insertMessage(projectId, "system", `實現失敗：${result.message}`, undefined, runId);
      publish(projectId, "run_status", { runId, status: "failed", error: result.message });
    }
  } catch (e) {
    if (isRunCancelled(runId)) return;
    const message = e instanceof Error ? e.message : String(e);
    withDb((db) => {
      const r = db.runs.find((x) => x.id === runId);
      if (!r || r.status === "cancelled") return;
      r.status = "failed";
      r.error_summary = message;
      r.finished_at = now();
    });
    updateProject(projectId, { status: "failed" });
    publish(projectId, "error", { message });
  } finally {
    runAbortControllers.delete(runId);
  }
}

function registerAsset(
  projectId: string,
  filename: string,
  mediaType: string,
  source: string,
  filePath: string,
  prompt?: string
) {
  withDb((db) => {
    const i = db.assets.findIndex((a) => a.project_id === projectId && a.filename === filename);
    const row = {
      id: ulid(),
      project_id: projectId,
      filename,
      media_type: mediaType,
      source,
      prompt: prompt ?? null,
      path: filePath,
      created_at: now(),
    };
    if (i >= 0) db.assets[i] = row;
    else db.assets.push(row);
  });
}

function writePreviewHtml(project: Project) {
  const html = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(project.title)}</title>
<style>
body{font-family:Inter,system-ui,sans-serif;margin:0;background:#fff;color:#111}
header{padding:14px 16px;border-bottom:1px solid #eee;display:flex;justify-content:space-between;align-items:center}
h1{font-size:17px;margin:0}
main{padding:8px}
.todo{display:flex;gap:10px;align-items:center;padding:12px 10px;border-radius:12px}
.todo:hover{background:#fafafa}
.todo.done span{color:#737373;text-decoration:line-through}
footer{display:flex;gap:8px;padding:10px;border-top:1px solid #eee;background:#fafafa}
input[type=text]{flex:1;border:1px solid #e5e5e5;border-radius:10px;padding:10px}
button{border:0;background:#111;color:#fff;border-radius:10px;padding:10px 12px;font-weight:600;cursor:pointer}
</style></head><body>
<header><h1 id="title">Loading…</h1><span style="font-size:11px;color:#737373">persisted</span></header>
<main id="list"></main>
<footer>
  <input id="new" type="text" placeholder="新增一筆…"/>
  <button id="add">Add</button>
</footer>
<script>
async function load(){
  const r=await fetch('/api/projects/${project.id}/preview-data');
  const data=await r.json();
  document.getElementById('title').textContent=data.title||'App';
  const list=document.getElementById('list');
  list.innerHTML='';
  (data.todos||[]).forEach(t=>{
    const row=document.createElement('label');
    row.className='todo'+(t.done?' done':'');
    row.innerHTML='<input type="checkbox"/><span></span>';
    row.querySelector('span').textContent=t.title;
    row.querySelector('input').checked=!!t.done;
    row.querySelector('input').onchange=async(e)=>{
      t.done=e.target.checked; row.classList.toggle('done',t.done); await save(data);
    };
    list.appendChild(row);
  });
  window.__data=data;
}
async function save(data){
  await fetch('/api/projects/${project.id}/preview-data',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
}
document.getElementById('add').onclick=async()=>{
  const input=document.getElementById('new');
  const title=input.value.trim(); if(!title) return;
  window.__data.todos.push({id:String(Date.now()),title,done:false});
  input.value=''; await save(window.__data); load();
};
load();
</script></body></html>`;
  fs.writeFileSync(path.join(project.workspace_path, "preview.html"), html);
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("cancelled"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(new Error("cancelled"));
    };
    signal?.addEventListener("abort", onAbort);
  }).catch((e) => {
    if (e instanceof Error && e.message === "cancelled") return;
    throw e;
  });
}

export function listFiles(projectId: string, rel = "") {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  const target = assertInsideWorkspace(project.workspace_path, path.join(project.workspace_path, rel));
  if (!fs.existsSync(target)) return [];
  const st = fs.statSync(target);
  if (st.isFile()) return [{ name: path.basename(target), path: rel, type: "file" }];
  return fs.readdirSync(target).map((name) => {
    const p = path.join(target, name);
    return {
      name,
      path: path.join(rel, name).replace(/\\/g, "/"),
      type: fs.statSync(p).isDirectory() ? "dir" : "file",
    };
  });
}

export function readFileSafe(projectId: string, rel: string) {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  const target = assertInsideWorkspace(project.workspace_path, path.join(project.workspace_path, rel));
  return fs.readFileSync(target, "utf8");
}

export function writeFileSafe(projectId: string, rel: string, content: string) {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  const target = assertInsideWorkspace(project.workspace_path, path.join(project.workspace_path, rel));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  writePreviewHtml(project);
  publish(projectId, "preview", { rev: Date.now() });
  return { ok: true, previewRev: Date.now() };
}

export function cancelRun(projectId: string) {
  const keepReady = hasSuccessfulPreview(projectId);
  const result = withDb((db) => {
    const run = [...db.runs]
      .filter((r) => r.project_id === projectId && ["running", "awaiting_confirm", "queued"].includes(r.status))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!run) return { ok: false as const };
    run.status = "cancelled";
    run.finished_at = now();
    for (const a of db.attempts) {
      if (a.run_id === run.id && a.status === "running") {
        a.status = "cancelled";
        a.finished_at = now();
      }
    }
    const p = db.projects.find((x) => x.id === projectId);
    if (p) {
      p.status = keepReady ? "ready" : "cancelled";
      p.updated_at = now();
    }
    return { ok: true as const, runId: run.id };
  });
  if (result.ok) {
    runAbortControllers.get(result.runId)?.abort();
    runAbortControllers.delete(result.runId);
    insertMessage(projectId, "system", "已取消執行。");
    publish(projectId, "run_status", { runId: result.runId, status: "cancelled" });
  }
  return result;
}

export function retryFailed(projectId: string) {
  const project = getProject(projectId);
  if (!project?.idea) throw new Error("no_idea");
  return startDecomposeRun(projectId, project.idea, "manual_retry", `retry:${ulid()}`);
}

export async function generateAssetForProject(projectId: string, prompt: string, filename = "gen.png") {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  const safeName = safeBasename(filename, `asset-${Date.now()}.png`);
  const outPath = assertInsideWorkspace(
    project.workspace_path,
    path.join(project.workspace_path, "assets", safeName)
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const gen = await generateImage({
    prompt,
    outPath,
    model: config.hfImageModel,
    token: config.hfToken,
    mock: config.mockHf,
  });
  if (!gen.ok) throw new Error(gen.message);
  registerAsset(projectId, safeName, "image", gen.mock ? "system" : "huggingface", outPath, prompt);
  return listAssets(projectId).find((a) => a.filename === safeName);
}

export function latestRun(projectId: string) {
  return [...loadDb().runs]
    .filter((r) => r.project_id === projectId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
}
