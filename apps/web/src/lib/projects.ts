import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { ulid } from "ulid";
import { config } from "./config";
import { publish } from "./sse";
import {
  buildScopeFromIdea,
  buildScopeFromConversation,
  buildMockAgentIntent,
  classifyIdeaIntentFast,
  intentAgentPrompt,
  isScopeConfirmPhrase,
  mockImplementWorkspace,
  parseClarifyAgentJson,
  parseIntentAgentJson,
  stackPolicyForPrompt,
  resolveProductStack,
  parseQualityAbVariant,
  qualityAbPromptBlock,
  scoreWorkspaceQuality,
  richProductScaffold,
  type IdeaIntentResult,
  type ScopeSummary,
  type QualityAbVariant,
} from "@relay/harness";
import {
  runWithRetry,
  executeCursorCliAttempt,
  type RunnerEvent,
  type StartAttemptInput,
} from "@relay/cursor-runner";
import { loadDb, withDb, type Project, type ChatMessage, type Asset } from "./store";
import { assertInsideWorkspace, safeBasename } from "./paths";
import { getAssetPipelineReadiness } from "./asset-pipeline";
import { clientIp, tryAcquireRunSlot } from "./rate-limit";
import { isAuthEnabled, readSessionUserId } from "./auth";
import { readVisitorId } from "./visitor";
import { buildFrontendApp, hasFrontendDist, hasWorkspaceProduct } from "./frontend-build";
import { startLivePreviewBuilder } from "./live-preview";
import {
  buildMediaPlan,
  detectMediaKind,
  materializeMediaPlan,
  mediaPlanPromptBlock,
} from "./media-plan";
import { ensureProjectBackend, stopProjectBackend } from "./project-backend";
import {
  assertFenceOn,
  assertFenceOrReject,
  claimImplementOn,
  completeClaimOn,
  expireStaleClaims,
  expireStaleClaimsOn,
  fenceStillValid,
  hasActiveImplementClaimOn,
  invalidateClaimOn,
  rejectBusyOn,
  renewLease,
} from "./work-claim";
import {
  ensureProjectCursorChat,
  writeRelayAgentContext,
  rotateProjectCursorChat,
  newSessionBootstrapPrompt,
  isCursorSessionDeadError,
  updateProjectCursorChat,
} from "./cursor-session";
import {
  abortProjectDrain,
  beginCursorTurn,
  buildSteerDrainPrompt,
  claimPendingSteerItems,
  clearDrainAbort,
  discardSteerForRun,
  endCursorTurn,
  enqueueSteer,
  findSteerByIdempotency,
  getActiveCursorTurn,
  hasActiveCursorTurn,
  listPendingSteer,
  markSteerItemsDone,
  registerDrainAbort,
  requeueDrainingSteer,
  STEER_MAX_MESSAGE_CHARS,
} from "./soft-steer";
import {
  formatUiQaRemediationPrompt,
  runPreviewUiQa,
  uiQaEnabled,
  uiQaNeedsRemediation,
} from "./ui-qa";

function bindCursorSessionEvents(projectId: string, onEvent: (e: RunnerEvent) => void) {
  return (e: RunnerEvent) => {
    if (e.type === "session" && e.chatId) updateProjectCursorChat(projectId, e.chatId);
    onEvent(e);
  };
}

/** Run one Cursor CLI attempt bound to the project session; rotate + bootstrap if resume is dead. */
async function runProjectCursorAttempt(
  projectId: string,
  input: Omit<StartAttemptInput, "chatId"> & { chatId?: string | null },
  onEvent: (e: RunnerEvent) => void,
  signal: AbortSignal
) {
  writeRelayAgentContext(projectId);
  // Always prefer the project-bound id in the store (survives mid-run rotation).
  await ensureProjectCursorChat(projectId);
  let chatId =
    getProject(projectId)?.cursor_chat_id?.trim() || input.chatId?.trim() || (await ensureProjectCursorChat(projectId));
  const wrapped = bindCursorSessionEvents(projectId, onEvent);
  let result = await executeCursorCliAttempt({ ...input, chatId }, wrapped, signal);
  if (!result.ok && isCursorSessionDeadError(result.message) && !signal.aborted) {
    onEvent({ type: "log", line: "Cursor session 無法接續，改開新 session…" });
    const { previousId, chatId: neu } = await rotateProjectCursorChat(projectId, {
      reason: result.message,
    });
    writeRelayAgentContext(projectId);
    result = await executeCursorCliAttempt(
      {
        ...input,
        chatId: neu,
        prompt: newSessionBootstrapPrompt(projectId, input.prompt, previousId),
      },
      wrapped,
      signal
    );
  }
  return result;
}

function enqueueFollowUpMessage(projectId: string, trimmed: string, idempotencyKey?: string) {
  const key = idempotencyKey?.trim();
  if (key) {
    const existing = findSteerByIdempotency(projectId, key);
    if (existing) {
      return {
        messageId: existing.message_id,
        intent: "steer" as const,
        steered: true as const,
        queued: true as const,
        replay: true as const,
        runId: existing.bound_run_id,
      };
    }
  }

  const turn = getActiveCursorTurn(projectId);
  const runId =
    turn?.runId ||
    loadDb().runs.find(
      (r) => r.project_id === projectId && ["queued", "running", "awaiting_confirm"].includes(r.status)
    )?.id ||
    null;
  const userMessageId = insertMessage(projectId, "user", trimmed, {
    type: "steer",
    status: "queued",
    reason: "mid_turn_followup",
    bound_run_id: runId || undefined,
  });
  // Fold into idea notes when aligning so confirm scope still sees the supplement
  const project = getProject(projectId);
  if (project?.status === "awaiting_confirm") {
    withDb((db) => {
      const p = db.projects.find((x) => x.id === projectId);
      if (p) {
        const prev = p.idea || "";
        if (!prev.includes(trimmed)) {
          p.idea = `${prev}\n[客製] ${trimmed}`.trim();
          p.updated_at = now();
        }
      }
    });
    writeScopeFromChat(projectId);
  }
  enqueueSteer({
    projectId,
    messageId: userMessageId,
    text: trimmed,
    boundRunId: runId,
    boundTurnKind: turn?.kind || null,
    idempotencyKey: key || null,
  });
  insertMessage(projectId, "mike", "已收下，將在目前步驟後接續。", {
    type: "steer",
    status: "queued",
    hint: true,
  });
  writeRelayAgentContext(projectId);
  return {
    messageId: userMessageId,
    intent: "steer" as const,
    steered: true as const,
    queued: true as const,
    runId,
  };
}

function finishCursorTurn(
  projectId: string,
  token: string | null | undefined,
  opts?: { cancelled?: boolean; skipDrain?: boolean; runId?: string | null }
) {
  if (opts?.cancelled) {
    discardSteerForRun(projectId, opts.runId ?? null);
    abortProjectDrain(projectId);
  }
  const ended = endCursorTurn(projectId, token ?? undefined);
  if (!ended) return;
  if (!opts?.cancelled && !opts?.skipDrain) {
    void drainSteerIfNeeded(projectId);
  }
}

async function drainSteerIfNeeded(projectId: string) {
  if (hasActiveCursorTurn(projectId)) return;
  const projectGate = getProject(projectId);
  // Do not auto-advance builds from a failed/cancelled project state
  if (projectGate && ["failed", "cancelled"].includes(projectGate.status)) return;

  const pending = listPendingSteer(projectId);
  if (!pending.length) return;
  const drainToken = beginCursorTurn(projectId, "steer_drain");
  if (!drainToken) return;

  const items = claimPendingSteerItems(projectId);
  if (!items.length) {
    endCursorTurn(projectId, drainToken);
    return;
  }

  const project = getProject(projectId);
  if (!project) {
    requeueDrainingSteer(items.map((i) => i.id));
    endCursorTurn(projectId, drainToken);
    return;
  }

  const ac = new AbortController();
  registerDrainAbort(projectId, ac);
  try {
    if (ac.signal.aborted) {
      requeueDrainingSteer(items.map((i) => i.id));
      return;
    }
    writeRelayAgentContext(projectId);
    insertMessage(projectId, "mike", "已收到你的補充，接著處理。", {
      type: "steer",
      stage: "draining",
      count: items.length,
    });
    const prompt = buildSteerDrainPrompt(items.map((i) => i.text));
    const result = await runProjectCursorAttempt(
      projectId,
      {
        runId: `steer:${items[0]!.id}`,
        projectId,
        workspacePath: project.workspace_path,
        prompt,
        attemptNo: 1,
        heartbeatTimeoutMs: Math.min(config.heartbeatTimeoutMs, 120_000),
        hardTimeoutMs: Math.min(config.hardTimeoutMs, 300_000),
      },
      () => {
        /* drain progress optional */
      },
      ac.signal
    );
    if (ac.signal.aborted) {
      requeueDrainingSteer(items.map((i) => i.id));
      return;
    }
    if (!result.ok) {
      requeueDrainingSteer(items.map((i) => i.id));
      insertMessage(
        projectId,
        "mike",
        `補充接續未完成（${result.message}）。你可以再送一次。`,
        { type: "steer", status: "error" }
      );
      return;
    }
    markSteerItemsDone(items.map((i) => i.id));
    for (const it of items) {
      updateMessage(it.message_id, {
        activity: { type: "steer", status: "applied", reason: "mid_turn_followup" },
      });
    }
    insertMessage(projectId, "mike", "已依你的補充繼續。", {
      type: "steer",
      status: "applied",
    });
  } catch (e) {
    requeueDrainingSteer(items.map((i) => i.id));
    if (!ac.signal.aborted) {
      insertMessage(projectId, "system", e instanceof Error ? e.message : String(e), {
        type: "steer",
        status: "error",
      });
    }
  } finally {
    clearDrainAbort(projectId, ac);
    endCursorTurn(projectId, drainToken);
    const p = getProject(projectId);
    if (p && !["failed", "cancelled"].includes(p.status) && listPendingSteer(projectId).length) {
      void drainSteerIfNeeded(projectId);
    }
  }
}

/** Optional request context for concurrency limits when confirming via chat */
let lastRequestForLimits: Request | null = null;
export function setMessageRequestContext(req: Request | null) {
  lastRequestForLimits = req;
}

function actorFromLastRequest(): string | null {
  if (!lastRequestForLimits) return null;
  if (isAuthEnabled()) return readSessionUserId(lastRequestForLimits);
  return readVisitorId(lastRequestForLimits);
}

export type ProjectRow = Project;

/** Visitor-safe project DTO (no absolute paths / Cursor session ids / owner ids). */
export type PublicProject = Omit<
  Project,
  "workspace_path" | "cursor_chat_id" | "owner_visitor_id" | "backend_port"
>;

export type PublicAsset = Omit<Asset, "path"> & { relativePath: string };

/** In-process abort registry for active implement runs */
const runAbortControllers = new Map<string, AbortController>();

function now() {
  return new Date().toISOString();
}

export function toPublicProject(p: Project): PublicProject {
  const {
    workspace_path: _w,
    cursor_chat_id: _c,
    owner_visitor_id: _o,
    backend_port: _b,
    ...rest
  } = p;
  // Never expose owner_visitor_id on public DTOs (share read must stay read-only).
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
  const project = getProject(projectId);
  if (project && hasFrontendDist(project.workspace_path)) return true;
  const row = loadDb().preview_app_data.find((p) => p.project_id === projectId);
  if (!row) return false;
  try {
    const data = JSON.parse(row.payload_json);
    if (!data || typeof data !== "object") return false;
    // Todo seed alone is not "product ready" unless idea is actually a todo app
    if (data.kind === "todo") {
      const idea = getProject(projectId)?.idea || "";
      return detectPreviewKind(idea) === "todo" && Array.isArray(data.todos) && data.todos.length > 0;
    }
    if (data.kind === "game" && typeof data.score === "number") return true;
    if (data.kind === "app" && data.title) return true;
    if (Array.isArray(data.products) && data.products.length > 0) return true;
    if (Array.isArray(data.works) && data.works.length > 0) return true;
    if (Array.isArray(data.bookings)) return true;
    if (data.kind && data.kind !== "todo") return true;
    return false;
  } catch {
    return false;
  }
}

export function createProject(
  title = "",
  visitorId?: string | null,
  abVariant?: string | null
): ProjectRow {
  return withDb((db) => {
    const id = ulid();
    const ts = now();
    const workspace_path = path.join(config.workspacesRoot, id);
    fs.mkdirSync(path.join(workspace_path, "assets"), { recursive: true });
    fs.mkdirSync(path.join(workspace_path, "frontend", "src"), { recursive: true });
    fs.mkdirSync(path.join(workspace_path, "backend", "src"), { recursive: true });
    const row: Project = {
      id,
      title: title || "Untitled",
      idea: "",
      status: "draft",
      share_token: ulid().toLowerCase(),
      workspace_path,
      owner_visitor_id: visitorId || null,
      ab_variant: parseQualityAbVariant(abVariant),
      created_at: ts,
      updated_at: ts,
    };
    db.projects.push(row);
    return row;
  });
}

function projectAbVariant(project: Project | undefined | null): QualityAbVariant {
  return parseQualityAbVariant(project?.ab_variant);
}

function readWorkspaceText(workspacePath: string, rel: string): string {
  const full = path.join(workspacePath, rel);
  try {
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return "";
    return fs.readFileSync(full, "utf8");
  } catch {
    return "";
  }
}

function collectSrcBlob(dir: string, maxFiles = 40): string {
  if (!fs.existsSync(dir)) return "";
  const out: string[] = [];
  const walk = (d: string) => {
    if (out.length >= maxFiles) return;
    for (const name of fs.readdirSync(d)) {
      if (out.length >= maxFiles) return;
      const full = path.join(d, name);
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        if (name === "node_modules" || name === "dist") continue;
        walk(full);
      } else if (/\.(tsx?|jsx?|css|mjs|cjs)$/i.test(name)) {
        out.push(fs.readFileSync(full, "utf8").slice(0, 12_000));
      }
    }
  };
  walk(dir);
  return out.join("\n");
}

function scoreProjectWorkspace(workspacePath: string) {
  const assetsDir = path.join(workspacePath, "assets");
  const assetFilenames = fs.existsSync(assetsDir)
    ? fs.readdirSync(assetsDir).filter((n) => fs.statSync(path.join(assetsDir, n)).isFile())
    : [];
  return scoreWorkspaceQuality({
    researchMd: readWorkspaceText(workspacePath, ".relay/presentation-research.md"),
    previewHtml: readWorkspaceText(workspacePath, "preview.html"),
    appTsx: readWorkspaceText(workspacePath, "frontend/src/App.tsx"),
    stylesCss: readWorkspaceText(workspacePath, "frontend/src/styles.css"),
    assetFilenames,
    frontendSrcBlob: collectSrcBlob(path.join(workspacePath, "frontend", "src")),
    backendSrcBlob: collectSrcBlob(path.join(workspacePath, "backend", "src")),
    hasFrontendDist: hasFrontendDist(workspacePath),
  });
}

function seedRichScaffoldIfNeeded(project: Project) {
  if (projectAbVariant(project) !== "scaffold") return false;
  if (hasWorkspaceProduct(project.workspace_path)) return false;
  const files = richProductScaffold({
    idea: ideaBaseFromProject(project) || project.title,
    projectId: project.id,
    title: project.title,
  });
  for (const [rel, content] of Object.entries(files)) {
    const full = assertInsideWorkspace(project.workspace_path, path.join(project.workspace_path, rel));
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return true;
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

function updateMessage(
  messageId: string,
  patch: { body?: string; activity?: unknown }
) {
  let projectId = "";
  let body: string | undefined;
  let activity_json: string | null | undefined;
  withDb((db) => {
    const m = db.chat_messages.find((x) => x.id === messageId);
    if (!m) return;
    projectId = m.project_id;
    if (patch.body != null) m.body = patch.body;
    if (patch.activity !== undefined) {
      m.activity_json = patch.activity ? JSON.stringify(patch.activity) : null;
    }
    body = m.body;
    activity_json = m.activity_json;
  });
  // Include body so clients can patch immediately (debounced reload can miss the final frame)
  if (projectId) {
    publish(projectId, "message", {
      id: messageId,
      updated: true,
      body,
      activity: patch.activity,
      activity_json,
    });
  }
}

/**
 * Close stuck "進行中" implement bubbles (retries leave multiple live:true messages).
 * Call on attempt boundary / fail / cancel / success.
 */
function finalizeLiveImplementMessages(
  projectId: string,
  runId: string,
  opts: {
    stage: "done" | "failed" | "cancelled" | "superseded";
    body?: string;
    excludeMessageId?: string | null;
  }
) {
  const msgs = listMessages(projectId).filter((m) => {
    if (opts.excludeMessageId && m.id === opts.excludeMessageId) return false;
    if (runId && m.run_id && m.run_id !== runId) return false;
    try {
      const a = m.activity_json ? JSON.parse(m.activity_json) : null;
      return a?.type === "implement" && a?.live === true;
    } catch {
      return false;
    }
  });
  for (const m of msgs) {
    let prev: Record<string, unknown> = {};
    try {
      prev = m.activity_json ? JSON.parse(m.activity_json) : {};
    } catch {
      prev = {};
    }
    const steps = Array.isArray(prev.steps) ? prev.steps : [];
    updateMessage(m.id, {
      body:
        opts.body ??
        (opts.stage === "superseded"
          ? "這次嘗試已結束，改由後續重試接續。"
          : opts.stage === "cancelled"
            ? "實作已取消。"
            : opts.stage === "failed"
              ? "這次實作未完成。"
              : m.body),
      activity: {
        ...prev,
        type: "implement",
        stage: opts.stage,
        live: false,
        steps,
        processed: steps.length || prev.processed || 0,
      },
    });
  }
}

/** Prefer clarify.json; fall back to longest non-meta streamed assistant step. */
function resolveAgentReplyText(
  fileMessage: string | undefined,
  steps: { text: string }[],
  fallback: string
): string {
  const fromFile = (fileMessage || "").trim();
  if (fromFile.length >= 8) return fromFile;
  const fromSteps = [...steps]
    .map((s) => s.text.trim())
    .filter(
      (t) =>
        t.length >= 24 &&
        !t.startsWith("思考：") &&
        !t.startsWith("工具：") &&
        !t.startsWith("完成工具") &&
        !/^啟動|^讀取|^整理|^寫入|^agent |^開始呼叫|^吸收|^正在/.test(t)
    );
  const best = fromSteps.sort((a, b) => b.length - a.length)[0];
  if (best) return best;
  return fallback;
}

/** Turn agent stream-json / plaintext chunks into human-readable step lines. */
function humanizeAgentOutput(chunk: string): string[] {
  const out: string[] = [];
  for (const line of chunk.split(/\r?\n/)) {
    const s = line.trim();
    if (!s) continue;
    if (s.startsWith("{")) {
      try {
        const step = stepFromAgentJson(JSON.parse(s));
        if (step) out.push(step);
      } catch {
        /* partial JSON chunk — ignore */
      }
      continue;
    }
    if (s.length >= 3 && !/^[\],{:]+$/.test(s)) out.push(s.slice(0, 240));
  }
  return out;
}

const THINK_PREFIX = "思考：";

function stepFromAgentJson(j: Record<string, unknown>): string | null {
  const type = String(j.type || j.event || "");
  if (/thinking|reason/i.test(type)) {
    // Keep stream delta whitespace (do not trim) so tokens can merge into one line
    const raw = String(j.text ?? j.content ?? j.delta ?? "");
    if (!raw || !raw.replace(/\s/g, "")) return null;
    return `${THINK_PREFIX}${raw}`;
  }
  if (/tool_call|tool-call|toolCall/i.test(type) || j.tool_call || j.toolCall) {
    const tc = (j.tool_call || j.toolCall || j) as Record<string, unknown>;
    const name = String(tc.name || tc.tool || tc.toolName || j.name || "tool");
    const path = String(tc.path || tc.file || tc.filename || "").trim();
    return path ? `工具：${name} → ${path.slice(0, 80)}` : `工具：${name}`;
  }
  if (/tool_result|tool-result/i.test(type)) {
    const name = String(j.name || j.tool || "tool");
    return `完成工具：${name}`;
  }
  if (/assistant|message|agent/i.test(type) || j.message) {
    const msg = j.message as Record<string, unknown> | string | undefined;
    const text =
      typeof msg === "string"
        ? msg
        : contentToPlain(msg?.content ?? j.content ?? j.text);
    const t = text.trim();
    return t ? t.slice(0, 240) : null;
  }
  if (typeof j.text === "string" && j.text.trim()) return j.text.trim().slice(0, 240);
  return null;
}

/** Join streamed thinking tokens into one phrase. */
function joinThinkingDelta(prev: string, delta: string): string {
  if (!prev) return delta;
  if (!delta) return prev;
  if (/^\s/.test(delta) || /\s$/.test(prev) || /[-/(\[{]$/.test(prev)) return prev + delta;
  if (/[A-Za-z0-9]$/.test(prev) && /^[A-Za-z0-9]/.test(delta)) return `${prev} ${delta}`;
  return prev + delta;
}

/**
 * Append a live step. Consecutive `思考：…` deltas coalesce into one line
 * (e.g. "思考：user" + "asked" → "思考：user asked").
 */
function appendLiveStep(steps: { text: string }[], text: string): boolean {
  if (text.startsWith(THINK_PREFIX)) {
    const delta = text.slice(THINK_PREFIX.length);
    if (!delta.replace(/\s/g, "")) return false;
    const last = steps[steps.length - 1];
    if (last?.text.startsWith(THINK_PREFIX)) {
      const prev = last.text.slice(THINK_PREFIX.length);
      let joined = joinThinkingDelta(prev, delta).replace(/\s+/g, " ");
      // collapse only internal multi-spaces from bad joins; keep single spaces
      if (joined.length > 480) joined = `${joined.slice(0, 477)}…`;
      const next = `${THINK_PREFIX}${joined}`;
      if (next === last.text) return false;
      last.text = next;
      return true;
    }
    let body = delta.replace(/^\s+/, "");
    if (body.length > 480) body = `${body.slice(0, 477)}…`;
    steps.push({ text: `${THINK_PREFIX}${body}` });
    return true;
  }

  const t = text.trim();
  if (t.length < 2) return false;
  const clipped = t.length > 240 ? `${t.slice(0, 237)}…` : t;
  if (steps.length && steps[steps.length - 1]!.text === clipped) return false;
  steps.push({ text: clipped });
  return true;
}

function contentToPlain(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part) return String((part as { text: unknown }).text || "");
      return "";
    })
    .join("")
    .trim();
}

function updateProject(id: string, patch: Partial<Project>) {
  withDb((db) => {
    const i = db.projects.findIndex((p) => p.id === id);
    if (i < 0) return;
    db.projects[i] = { ...db.projects[i], ...patch, updated_at: now() };
  });
}

export function setProjectTitle(projectId: string, title: string) {
  const trimmed = title.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    throw Object.assign(new Error("Title is required"), { code: "validation_error" });
  }
  if (trimmed.length > 80) {
    throw Object.assign(new Error("Title must be 80 characters or fewer"), { code: "validation_error" });
  }
  if (!getProject(projectId)) {
    throw Object.assign(new Error("not_found"), { code: "not_found" });
  }
  updateProject(projectId, { title: trimmed });
  return getPublicProject(projectId)!;
}

export function deleteProject(projectId: string) {
  const project = getProject(projectId);
  if (!project) {
    throw Object.assign(new Error("not_found"), { code: "not_found" });
  }

  // Abort any in-flight implement for this project
  const runIds = loadDb()
    .runs.filter((r) => r.project_id === projectId)
    .map((r) => r.id);
  for (const runId of runIds) {
    runAbortControllers.get(runId)?.abort();
    runAbortControllers.delete(runId);
  }
  stopProjectBackend(projectId);

  withDb((db) => {
    invalidateClaimOn(db, projectId, "delete_project");
    const runIdSet = new Set(db.runs.filter((r) => r.project_id === projectId).map((r) => r.id));
    db.attempts = db.attempts.filter((a) => !runIdSet.has(a.run_id));
    db.runs = db.runs.filter((r) => r.project_id !== projectId);
    db.chat_messages = db.chat_messages.filter((m) => m.project_id !== projectId);
    db.assets = db.assets.filter((a) => a.project_id !== projectId);
    db.preview_app_data = db.preview_app_data.filter((p) => p.project_id !== projectId);
    if (db.work_items) db.work_items = db.work_items.filter((w) => w.project_id !== projectId);
    if (db.claim_events) db.claim_events = db.claim_events.filter((e) => e.project_id !== projectId);
    db.projects = db.projects.filter((p) => p.id !== projectId);
  });

  // Remove workspace dir only if it sits under configured workspaces root
  try {
    const root = path.resolve(config.workspacesRoot);
    const ws = path.resolve(project.workspace_path);
    if (ws === root || ws.startsWith(root + path.sep)) {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  } catch {
    /* best-effort filesystem cleanup */
  }

  return { ok: true as const, id: projectId };
}

function findPendingAmbiguousMessage(projectId: string) {
  return [...listMessages(projectId)].reverse().find((m) => {
    if (m.role !== "user") return false;
    try {
      const a = m.activity_json ? JSON.parse(m.activity_json) : null;
      return a?.type === "intent" && a?.result === "ambiguous";
    } catch {
      return false;
    }
  });
}

export function postMessage(projectId: string, text: string, idempotencyKey?: string) {
  expireStaleClaims();
  const project = getProject(projectId);
  if (!project) throw Object.assign(new Error("not_found"), { code: "not_found" });
  const trimmed = text.trim();
  if (trimmed.length < 2) throw Object.assign(new Error("Message too short"), { code: "validation_error" });
  if (trimmed.length > STEER_MAX_MESSAGE_CHARS) {
    throw Object.assign(
      new Error(`訊息過長（最多 ${STEER_MAX_MESSAGE_CHARS} 字），請精簡後再送。`),
      { code: "validation_error" }
    );
  }

  const midTurn =
    hasActiveCursorTurn(projectId) || ["queued", "running"].includes(project.status);
  // Confirm-start while build is running/queued → busy (FR-007), never soft-steer enqueue
  if (isScopeConfirmPhrase(trimmed) && ["queued", "running"].includes(project.status)) {
    throw Object.assign(new Error("建置已在進行"), { code: "busy" });
  }
  // Soft-steer chat follow-ups while a Cursor turn / build is in progress
  if (midTurn && !isScopeConfirmPhrase(trimmed)) {
    const steered = enqueueFollowUpMessage(projectId, trimmed, idempotencyKey);
    // Recovery: persisted queue + zombie running status with no live turn → try drain
    if (!hasActiveCursorTurn(projectId)) {
      void drainSteerIfNeeded(projectId);
    }
    return steered;
  }

  // Clarify-in-chat: customize or confirm — no modal
  if (project.status === "awaiting_confirm") {
    const run = [...loadDb().runs]
      .filter((r) => r.project_id === projectId && r.status === "awaiting_confirm")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

    if (isScopeConfirmPhrase(trimmed)) {
      const questionsReady = listMessages(projectId).some((m) => {
        if (m.role !== "mike") return false;
        try {
          const a = m.activity_json ? JSON.parse(m.activity_json) : null;
          return a?.type === "clarify" && (a?.stage === "questions" || a?.ack === true || a?.stage === "fallback");
        } catch {
          return false;
        }
      });
      if (!questionsReady) {
        const userMessageId = insertMessage(projectId, "user", trimmed, {
          type: "clarify",
          result: "early_confirm",
        });
        insertMessage(
          projectId,
          "mike",
          "我還在整理對齊問題，稍等一下再確認開始建置會比較準。",
          { type: "clarify", stage: "agent_running" },
          run?.id
        );
        return {
          messageId: userMessageId,
          intent: "clarify" as const,
          runId: run?.id || null,
          awaitingConfirm: true,
          clarifying: true,
        };
      }

      const userMessageId = insertMessage(projectId, "user", trimmed, {
        type: "scope_confirm",
        result: "confirm",
      });
      const scope = writeScopeFromChat(projectId);
      insertMessage(projectId, "mike", "好，開始建置。", { type: "scope_confirm", scope }, run?.id);
      const ip = lastRequestForLimits ? clientIp(lastRequestForLimits) : "local";
      const slot = tryAcquireRunSlot(ip);
      if (!slot.ok) {
        insertMessage(projectId, "system", slot.reason);
        throw Object.assign(new Error(slot.reason), { code: "concurrency_limited" });
      }
      try {
        const confirmed = confirmRun(projectId, {
          onImplementDone: slot.release,
          actorId: actorFromLastRequest(),
        });
        return {
          messageId: userMessageId,
          intent: "idea" as const,
          runId: confirmed.runId,
          awaitingConfirm: false,
          confirmed: true,
          scope,
        };
      } catch (e) {
        slot.release();
        const msg = e instanceof Error ? e.message : String(e);
        insertMessage(projectId, "system", `無法開始建置：${msg}`);
        throw e;
      }
    }

    const userMessageId = insertMessage(projectId, "user", trimmed, {
      type: "clarify",
      result: "note",
    });
    // Fold customization into working idea notes (keep original idea; append)
    withDb((db) => {
      const p = db.projects.find((x) => x.id === projectId);
      if (p) {
        const prev = p.idea || "";
        if (!prev.includes(trimmed)) {
          p.idea = `${prev}\n[客製] ${trimmed}`.trim();
          p.updated_at = now();
        }
      }
    });
    writeScopeFromChat(projectId);
    const progressMsgId = insertMessage(
      projectId,
      "mike",
      "…",
      {
        type: "clarify",
        stage: "agent_running",
        live: true,
        steps: [],
        processed: 0,
      },
      run?.id
    );
    void runClarifyFollowUp(projectId, run?.id || "", trimmed, progressMsgId);
    return {
      messageId: userMessageId,
      intent: "clarify" as const,
      runId: run?.id || null,
      awaitingConfirm: true,
      clarifying: true,
    };
  }

  const pendingAmbiguous = findPendingAmbiguousMessage(projectId);
  const intentInput = {
    text: trimmed,
    hasIdea: Boolean(project.idea?.trim()),
    status: project.status,
    hasPendingAmbiguous: Boolean(pendingAmbiguous),
  };

  // Structural fast-path only (greetings / filler / explicit confirm) — no product regex
  const fast = classifyIdeaIntentFast(intentInput);
  if (fast) {
    return applyIntentDecision(projectId, trimmed, fast, pendingAmbiguous, idempotencyKey);
  }

  // Running / active turn already handled above via soft-steer enqueue

  // Default: instant semantic classify. Cursor is reserved for clarify/implement —
  // spawning agent here made the first message hang on "1 step" with almost no UI stream.
  if (!config.intentAgent || config.mockCursor) {
    return applyIntentDecision(
      projectId,
      trimmed,
      buildMockAgentIntent(intentInput),
      pendingAmbiguous,
      idempotencyKey
    );
  }

  const userMessageId = insertMessage(projectId, "user", trimmed, {
    type: "intent",
    result: "pending",
    reason: "agent_classifying",
  });
  // No user-facing judgment copy — UI shows a neutral live spinner until agent finishes
  const progressMsgId = insertMessage(projectId, "mike", "…", {
    type: "intent",
    stage: "agent_running",
    live: true,
    steps: [],
    processed: 0,
  });
  void runIntentClassify(projectId, intentInput, userMessageId, progressMsgId, pendingAmbiguous?.id, idempotencyKey);
  return {
    messageId: userMessageId,
    intent: "classifying" as const,
    runId: null,
    awaitingConfirm: false,
    classifying: true,
  };
}

function applyIntentDecision(
  projectId: string,
  trimmed: string,
  intent: IdeaIntentResult,
  pendingAmbiguous: ChatMessage | undefined,
  idempotencyKey?: string,
  existingUserMessageId?: string
) {
  if (intent.result === "idea") {
    const active = loadDb().runs.find(
      (r) => r.project_id === projectId && ["queued", "running"].includes(r.status)
    );
    if (active) {
      throw Object.assign(new Error("A run is already in progress"), { code: "busy" });
    }
  }

  const userMessageId =
    existingUserMessageId ||
    insertMessage(projectId, "user", trimmed, {
      type: "intent",
      result: intent.result,
      reason: intent.reason,
    });

  if (existingUserMessageId) {
    updateMessage(existingUserMessageId, {
      activity: { type: "intent", result: intent.result, reason: intent.reason },
    });
  }

  if (intent.result === "non_idea" || intent.result === "ambiguous") {
    insertMessage(projectId, intent.replyPersona, intent.replyBody, {
      type: "intent",
      result: intent.result,
      reason: intent.reason,
      guide: true,
      pendingConfirmMessageId: intent.result === "ambiguous" ? userMessageId : undefined,
    });
    return {
      messageId: userMessageId,
      intent: intent.result,
      runId: null,
      awaitingConfirm: false,
      needsIntentConfirm: intent.result === "ambiguous",
    };
  }

  let ideaText = trimmed;
  if (intent.reason === "explicit_confirm") {
    if (!pendingAmbiguous) {
      insertMessage(projectId, "mike", "目前沒有待確認的構想。請描述想做的應用，或點一個建議範例。", {
        type: "intent",
        result: "non_idea",
        reason: "confirm_without_pending",
      });
      return {
        messageId: userMessageId,
        intent: "non_idea" as const,
        runId: null,
        awaitingConfirm: false,
      };
    }
    ideaText = pendingAmbiguous.body;
  }
  return beginIdeaRun(projectId, ideaText, userMessageId, idempotencyKey);
}

/**
 * Optional Cursor intent classify (RELAY_INTENT_AGENT=1 only).
 * Streams agent logs into the progress bubble — default path no longer uses this.
 */
async function runIntentClassify(
  projectId: string,
  intentInput: {
    text: string;
    hasIdea: boolean;
    status?: string;
    hasPendingAmbiguous?: boolean;
  },
  userMessageId: string,
  progressMsgId: string,
  pendingAmbiguousId: string | undefined,
  idempotencyKey?: string
) {
  const project = getProject(projectId);
  if (!project) return;
  const intentToken = beginCursorTurn(projectId, "intent");
  if (!intentToken) return;

  const intentPath = path.join(project.workspace_path, "intent.json");
  let intent: IdeaIntentResult | null = null;
  let via: "cursor" | "mock" | "error" = "cursor";
  const steps: { text: string }[] = [];
  let dirty = false;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let finished = false;
  let startIdea = false;

  try {
  const flushProgress = () => {
    if (finished || !dirty) return;
    dirty = false;
    updateMessage(progressMsgId, {
      body: steps.length ? `…（${steps.length}）` : "…",
      activity: {
        type: "intent",
        stage: "agent_running",
        live: true,
        steps: steps.map((s) => ({ text: s.text })),
        processed: steps.length,
      },
    });
  };
  const pushStep = (text: string) => {
    if (finished) return;
    if (appendLiveStep(steps, text)) {
      dirty = true;
      if (flushTimer) return;
      flushTimer = setTimeout(() => {
        flushTimer = null;
        flushProgress();
      }, 280);
    }
  };

  try {
    const result = await runProjectCursorAttempt(
      projectId,
      {
        runId: `intent:${userMessageId}`,
        projectId,
        workspacePath: project.workspace_path,
        prompt: intentAgentPrompt(intentInput),
        attemptNo: 1,
        heartbeatTimeoutMs: Math.min(config.heartbeatTimeoutMs, 60_000),
        hardTimeoutMs: Math.min(config.hardTimeoutMs, 90_000),
      },
      (e) => {
        publish(projectId, "activity", e);
        if (e.type === "log") {
          const humans = humanizeAgentOutput(e.line || "");
          if (humans.length) for (const h of humans) pushStep(h);
          else if (e.line?.trim() && !e.line.trim().startsWith("{")) pushStep(e.line.trim().slice(0, 240));
        } else if (e.type === "attempt_started") {
          pushStep("開始判斷…");
        }
      },
      new AbortController().signal
    );
    if (!result.ok) throw new Error(result.message);
    via = "cursor";
    const raw = fs.existsSync(intentPath) ? fs.readFileSync(intentPath, "utf8") : "";
    intent = parseIntentAgentJson(raw);
    if (!intent) {
      // Prefer starting clarify over blocking — agent can ask once more there
      intent = buildMockAgentIntent(intentInput);
      via = "error";
    }
  } catch (e) {
    via = "error";
    intent = buildMockAgentIntent(intentInput);
    insertMessage(
      projectId,
      "system",
      `意圖判斷 agent 未完成（${e instanceof Error ? e.message : String(e)}），改以語意後備判定。`,
      { type: "intent", stage: "fallback", via }
    );
  }

  finished = true;
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  if (!intent) intent = buildMockAgentIntent(intentInput);

  // Replace progress bubble with final guide or remove before beginIdeaRun
  if (intent.result === "idea") {
    updateMessage(progressMsgId, {
      body: "好，我當成要做產品來對齊範圍。",
      activity: {
        type: "intent",
        result: "idea",
        reason: intent.reason,
        via,
        live: false,
      },
    });
  } else {
    updateMessage(progressMsgId, {
      body: intent.replyBody,
      activity: {
        type: "intent",
        result: intent.result,
        reason: intent.reason,
        via,
        guide: true,
        live: false,
        pendingConfirmMessageId: intent.result === "ambiguous" ? userMessageId : undefined,
      },
    });
  }

  updateMessage(userMessageId, {
    activity: { type: "intent", result: intent.result, reason: intent.reason, via },
  });
  publish(projectId, "message", { id: userMessageId, stage: "intent_done", result: intent.result });

  const pendingAmbiguous = pendingAmbiguousId
    ? listMessages(projectId).find((m) => m.id === pendingAmbiguousId)
    : findPendingAmbiguousMessage(projectId);

  if (intent.result === "idea") {
    startIdea = true;
  } else if (intent.result === "ambiguous" || intent.result === "non_idea") {
    // Progress message already carries the guide; keep pendingAmbiguous linkage on user msg
    void pendingAmbiguous;
  }
  } finally {
    endCursorTurn(projectId, intentToken);
  }
  if (startIdea) {
    try {
      beginIdeaRun(projectId, intentInput.text.trim(), userMessageId, idempotencyKey);
    } catch (e) {
      insertMessage(projectId, "system", e instanceof Error ? e.message : String(e), {
        type: "intent",
        result: "error",
      });
      void drainSteerIfNeeded(projectId);
    }
  } else {
    void drainSteerIfNeeded(projectId);
  }
}

/** Confirm an ambiguous message as the project idea (contracts/http-api). */
export function confirmIntent(projectId: string, messageId: string, confirm: boolean) {
  const project = getProject(projectId);
  if (!project) throw Object.assign(new Error("not_found"), { code: "not_found" });
  const msg = listMessages(projectId).find((m) => m.id === messageId && m.role === "user");
  if (!msg) throw Object.assign(new Error("message_not_found"), { code: "not_found" });
  let wasAmbiguous = false;
  try {
    const a = msg.activity_json ? JSON.parse(msg.activity_json) : null;
    wasAmbiguous = a?.type === "intent" && a?.result === "ambiguous";
  } catch {
    wasAmbiguous = false;
  }
  if (!wasAmbiguous) {
    throw Object.assign(new Error("message is not awaiting intent confirm"), { code: "validation_error" });
  }

  if (!confirm) {
    insertMessage(projectId, "mike", "好的，先不開始建置。你可以點建議範例，或再用一句話描述想做的應用。", {
      type: "intent",
      result: "non_idea",
      reason: "user_declined_confirm",
    });
    return { intent: "non_idea" as const, awaitingConfirm: false };
  }

  return beginIdeaRun(projectId, msg.body, messageId);
}

function beginIdeaRun(
  projectId: string,
  ideaText: string,
  userMessageId: string,
  idempotencyKey?: string
) {
  const project = getProject(projectId)!;
  // Failed/cancelled with real code → resume build instead of Mike re-asking from zero
  if (
    (project.status === "failed" || project.status === "cancelled") &&
    hasWorkspaceProduct(project.workspace_path)
  ) {
    withDb((db) => {
      const p = db.projects.find((x) => x.id === projectId);
      if (p && ideaText.trim()) {
        // Keep original idea base; append note only if user added new text
        const base = ideaBaseFromProject(p);
        if (ideaText.trim() !== base && !p.idea.includes(ideaText.trim())) {
          p.idea = `${p.idea || base}\n[客製] ${ideaText.trim()}`.trim();
          p.updated_at = now();
        }
      }
      const um = db.chat_messages.find((m) => m.id === userMessageId);
      if (um) um.run_id = um.run_id || undefined;
    });
    const resumed = resumeImplement(projectId, { actorId: actorFromLastRequest() });
    return {
      messageId: userMessageId,
      intent: "idea" as const,
      runId: resumed.runId,
      awaitingConfirm: false,
      resumed: true,
    };
  }

  const trigger: "initial" | "iterate" = project.idea?.trim() ? "iterate" : "initial";
  const key =
    idempotencyKey?.trim() ||
    `msg:${createHash("sha256").update(`${projectId}|${trigger}|${ideaText}`).digest("hex").slice(0, 24)}`;

  const claimed = withDb((db) => {
    const existing = db.runs.find((r) => r.project_id === projectId && r.idempotency_key === key);
    if (existing) {
      return { kind: "replay" as const, runId: existing.id, status: existing.status };
    }
    expireStaleClaimsOn(db);
    const active = db.runs.find(
      (r) => r.project_id === projectId && ["queued", "running", "awaiting_confirm"].includes(r.status)
    );
    const revising = active?.status === "awaiting_confirm";
    if (revising && active) {
      invalidateClaimOn(db, projectId, "superseded_by_revise");
      active.status = "cancelled";
      active.finished_at = now();
      active.error_summary = "superseded_by_revise";
    } else if (active) {
      throw Object.assign(new Error("A run is already in progress"), { code: "busy" });
    }
    const runId = ulid();
    const p = db.projects.find((x) => x.id === projectId)!;
    p.idea = ideaText;
    p.title = ideaText.slice(0, 32);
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
    // Link prior user message to run if present
    const um = db.chat_messages.find((m) => m.id === userMessageId);
    if (um) um.run_id = runId;
    return { kind: "new" as const, runId };
  });

  if (claimed.kind === "replay") {
    const scope = buildScopeFromIdea(ideaText, projectAbVariant(getProject(projectId)));
    return {
      messageId: userMessageId,
      intent: "idea" as const,
      runId: claimed.runId,
      awaitingConfirm: claimed.status === "awaiting_confirm",
      scope,
      replay: true,
    };
  }

  const result = finishDecompose(projectId, claimed.runId, ideaText);
  return { messageId: userMessageId, intent: "idea" as const, ...result };
}

function writeScopeFile(project: Project, scope: ScopeSummary) {
  const stack = resolveProductStack(ideaBaseFromProject(project), collectClarifications(project.id));
  fs.writeFileSync(
    path.join(project.workspace_path, "scope.md"),
    `# Scope\n\n## Delivery\n${
      stack.userConstrained
        ? `- 介面：${stack.frontend}\n- 資料：${stack.backend}`
        : `- 可互動的完整產品介面\n- 關鍵資料可留存並重新整理後仍在`
    }\n\n## Build\n${scope.build.map((b) => `- ${b}`).join("\n")}\n\n## Skip\n${scope.skip.map((b) => `- ${b}`).join("\n")}\n\n## Idea\n${project.idea || scope.title}\n`
  );
}

function ideaBaseFromProject(project: Project): string {
  const raw = project.idea || project.title || "";
  return raw.split("\n[客製]")[0].trim() || raw.trim();
}

function collectClarifications(projectId: string): string[] {
  const project = getProject(projectId);
  const fromIdea = (project?.idea || "")
    .split("\n")
    .filter((l) => l.startsWith("[客製]"))
    .map((l) => l.replace(/^\[客製\]\s*/, "").trim())
    .filter(Boolean);
  const fromMsgs = listMessages(projectId)
    .filter((m) => {
      if (m.role !== "user") return false;
      try {
        const a = m.activity_json ? JSON.parse(m.activity_json) : null;
        return a?.type === "clarify" || a?.type === "scope_confirm";
      } catch {
        return false;
      }
    })
    .filter((m) => {
      try {
        const a = m.activity_json ? JSON.parse(m.activity_json) : null;
        return a?.type === "clarify";
      } catch {
        return false;
      }
    })
    .map((m) => m.body.trim());
  return [...fromIdea, ...fromMsgs];
}

function writeScopeFromChat(projectId: string): ScopeSummary {
  const project = getProject(projectId)!;
  const scope = buildScopeFromConversation(
    ideaBaseFromProject(project),
    collectClarifications(projectId),
    projectAbVariant(project)
  );
  writeScopeFile(project, scope);
  return scope;
}

function finishDecompose(projectId: string, runId: string, idea: string) {
  const project = getProject(projectId)!;
  const draft = buildScopeFromIdea(idea, projectAbVariant(project));
  writeScopeFile(project, draft);

  // Live bubble — Cursor stream fills steps; avoid internal jargon in the initial frame
  const progressMsgId = insertMessage(
    projectId,
    "mike",
    "…",
    {
      type: "clarify",
      stage: "agent_running",
      live: true,
      steps: [],
      processed: 0,
    },
    runId
  );
  publish(projectId, "run_status", { runId, status: "awaiting_confirm", stage: "clarify" });
  publish(projectId, "stage", { runId, stage: "clarify", persona: "mike" });

  void runClarifyPass(projectId, runId, idea, progressMsgId);
  return { runId, awaitingConfirm: true, clarifying: true };
}

function clarifyAgentPrompt(idea: string, resumeHint?: string, abVariant: QualityAbVariant = "control"): string {
  void abVariant;
  return `You are Mike (team lead) on Relay. The user idea is:
"""
${idea}
"""
This may come from free typing OR a starter chip — treat both the same.
${resumeHint || ""}

SCOPE DEPTH (default): draftBuild must list a shippable multi-section product surface (brand hero, nav/anchors, ≥3 content blocks, media, primary conversion + states, persistence) — not 3-4 thin MVP bullets.

${stackPolicyForPrompt(idea)}

Write UTF-8 file clarify.json in this workspace with ONE JSON object:
{
  "message": "Traditional Chinese. Natural teammate voice. Restate understanding briefly, ask 2-3 specific clarifying questions about the PRODUCT (flow, content, completeness — closer to launch than a sparse demo). Invite 確認開始建置 when ready. Do NOT pitch or list programming languages/frameworks. Do NOT use fixed templates like「收到，已記進這次範圍」or quote-block echo of the user. No Build/Skip dump. No modal.",
  "questions": ["…","…"],
  "draftBuild": ["… shippable surface e.g. 品牌首屏、導覽、≥3 內容區、影像、主轉換＋狀態、資料留存 — not framework names …"],
  "draftSkip": ["… true cuts like payments/auth/CMS — NOT content depth or media …"]
}
Do not implement the app yet. Be specific to THIS idea's nouns (hero, CTA, cart, game rules, etc.). Goal: a real shippable product experience, not a demo shell.`;
}

function clarifyFollowUpPrompt(idea: string, userNote: string, priorMike?: string): string {
  return `You are Mike (team lead) on Relay continuing a clarify chat.

Product idea:
"""
${idea}
"""

${priorMike ? `Your previous message to the user:\n"""\n${priorMike.slice(0, 1200)}\n"""\n` : ""}
User just replied:
"""
${userNote}
"""

${stackPolicyForPrompt(idea, [userNote])}

Write UTF-8 file clarify-reply.json with ONE JSON object:
{
  "message": "Traditional Chinese. Natural reply as Mike. Absorb their note, update your understanding, ask only what still matters OR invite 確認開始建置. Forbidden: pitching languages/frameworks (React/Node/…). Forbidden: fixed templates such as「收到，已記進這次範圍：」+ blockquote +「還要補細節嗎」. Forbidden: dumping Build/Skip lists. Sound like a real teammate, not a form ACK."
}

Do not implement the app yet.`;
}

/** Cursor-driven Mike reply after user sends a clarify note (no canned ACK template). */
async function runClarifyFollowUp(
  projectId: string,
  runId: string,
  userNote: string,
  progressMsgId: string
) {
  const project = getProject(projectId);
  if (!project || project.status !== "awaiting_confirm") return;
  const followToken = beginCursorTurn(projectId, "clarify_followup", { runId: runId || null });
  if (!followToken) {
    // Race: another turn won — ensure this note is queued for drain
    enqueueSteer({
      projectId,
      messageId: progressMsgId,
      text: userNote,
      boundRunId: runId || null,
      boundTurnKind: "clarify_followup",
    });
    return;
  }

  try {
  const idea = ideaBaseFromProject(project);
  const replyPath = path.join(project.workspace_path, "clarify-reply.json");
  const steps: { text: string }[] = [];
  let dirty = false;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let finished = false;

  const flushProgress = (force = false) => {
    if (finished) return;
    if (!force && !dirty) return;
    dirty = false;
    updateMessage(progressMsgId, {
      body: `…（${steps.length}）`,
      activity: {
        type: "clarify",
        stage: "agent_running",
        live: true,
        steps: steps.map((s) => ({ text: s.text })),
        processed: steps.length,
      },
    });
  };
  const scheduleFlush = () => {
    if (finished) return;
    dirty = true;
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushProgress();
    }, 280);
  };
  const pushStep = (text: string) => {
    if (finished) return;
    if (appendLiveStep(steps, text)) scheduleFlush();
  };

  const priorMike = [...listMessages(projectId)]
    .reverse()
    .find((m) => m.role === "mike" && m.id !== progressMsgId)?.body;

  let message = "";
  let via: "cursor" | "error" = "cursor";

  try {
    // Always real Cursor agent — no mock / canned ACK templates
    const result = await runProjectCursorAttempt(
      projectId,
      {
        runId: `${runId || "clarify"}:followup`,
        projectId,
        workspacePath: project.workspace_path,
        prompt: clarifyFollowUpPrompt(idea, userNote, priorMike),
        attemptNo: 1,
        heartbeatTimeoutMs: Math.min(config.heartbeatTimeoutMs, 90_000),
        hardTimeoutMs: Math.min(config.hardTimeoutMs, 120_000),
      },
      (e) => {
        publish(projectId, "activity", e);
        if (e.type === "log") {
          const humans = humanizeAgentOutput(e.line || "");
          if (humans.length) for (const h of humans) pushStep(h);
          else if (e.line?.trim() && !e.line.trim().startsWith("{")) pushStep(e.line.trim().slice(0, 240));
        }
      },
      new AbortController().signal
    );
    if (!result.ok) throw new Error(result.message);
    via = "cursor";
    const raw = fs.existsSync(replyPath) ? fs.readFileSync(replyPath, "utf8") : "";
    const parsed = parseClarifyAgentJson(raw);
    if (parsed?.message) message = String(parsed.message).replace(/\\n/g, "\n");
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    message = `對齊回覆失敗（真實 agent 未完成）：${detail}\n\n請再送一次補充，或換句話說你的需求。`;
    via = "error";
  }

  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  finished = true;
  dirty = false;

  message = resolveAgentReplyText(
    message,
    steps,
    "對齊 agent 沒有寫出可用回覆。請再送一次，或直接說明你要改的點。"
  );

  if (getProject(projectId)?.status !== "awaiting_confirm") return;

  updateMessage(progressMsgId, {
    body: message,
    activity: {
      type: "clarify",
      stage: "questions",
      ack: true,
      via,
      live: false,
      steps: steps.map((s) => ({ text: s.text })),
      processed: steps.length,
    },
  });
  publish(projectId, "message", { id: progressMsgId, stage: "clarify_followup_done" });
  } finally {
    const cancelled = isRunCancelled(runId) || getProject(projectId)?.status !== "awaiting_confirm";
    finishCursorTurn(projectId, followToken, { cancelled, runId: runId || null });
  }
}

async function runClarifyPass(projectId: string, runId: string, idea: string, progressMsgId: string) {
  if (isRunCancelled(runId)) return;
  const project = getProject(projectId);
  if (!project || project.status !== "awaiting_confirm") return;
  const clarifyToken = beginCursorTurn(projectId, "clarify", { runId });
  if (!clarifyToken) return;

  try {
  const clarifyPath = path.join(project.workspace_path, "clarify.json");
  let message = "";
  let draftBuild: string[] | undefined;
  let draftSkip: string[] | undefined;
  let via: "cursor" | "error" = "cursor";

  const steps: { text: string }[] = [];
  let dirty = false;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let finished = false;

  const flushProgress = (force = false) => {
    if (finished) return;
    if (!force && !dirty) return;
    dirty = false;
    updateMessage(progressMsgId, {
      body: steps.length ? `…（${steps.length}）` : "…",
      activity: {
        type: "clarify",
        stage: "agent_running",
        live: true,
        steps: steps.map((s) => ({ text: s.text })),
        processed: steps.length,
      },
    });
  };

  const scheduleFlush = () => {
    if (finished) return;
    dirty = true;
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushProgress();
    }, 280);
  };

  const pushStep = (text: string) => {
    if (finished) return;
    if (appendLiveStep(steps, text)) scheduleFlush();
  };

  const onCursorEvent = (e: RunnerEvent) => {
    publish(projectId, "activity", e);
    if (e.type === "log") {
      const humans = humanizeAgentOutput(e.line || "");
      if (humans.length) {
        for (const h of humans) pushStep(h);
      } else if (e.line?.trim() && !e.line.trim().startsWith("{")) {
        pushStep(e.line.trim().slice(0, 240));
      }
    } else if (e.type === "heartbeat") {
      // Soft pulse without spamming identical lines
      if (steps.length <= 1) pushStep("agent 運作中…");
    } else if (e.type === "attempt_started") {
      pushStep("開始呼叫 agent");
    }
  };

  try {
    // Always real Cursor agent — never synthesize clarify from templates
    const result = await runProjectCursorAttempt(
      projectId,
      {
        runId: `${runId}:clarify`,
        projectId,
        workspacePath: project.workspace_path,
        prompt: clarifyAgentPrompt(
          idea,
          hasWorkspaceProduct(project.workspace_path)
            ? `\nIMPORTANT: frontend/ + backend/ already exist with real product code. Do NOT restart as if blank — acknowledge existing work, only ask what's still unclear for continuing.\n`
            : undefined,
          projectAbVariant(project)
        ),
        attemptNo: 1,
        heartbeatTimeoutMs: Math.min(config.heartbeatTimeoutMs, 90_000),
        hardTimeoutMs: Math.min(config.hardTimeoutMs, 180_000),
      },
      onCursorEvent,
      new AbortController().signal
    );
    if (!result.ok) throw new Error(result.message);
    via = "cursor";

    const raw = fs.existsSync(clarifyPath) ? fs.readFileSync(clarifyPath, "utf8") : "";
    const parsed = parseClarifyAgentJson(raw);
    if (parsed?.message) message = String(parsed.message).replace(/\\n/g, "\n");
    if (parsed?.draftBuild?.length) draftBuild = parsed.draftBuild;
    if (parsed?.draftSkip?.length) draftSkip = parsed.draftSkip;
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    via = "error";
    message = `對齊失敗：真實 agent 未完成（${detail}）。\n\n請確認本機 \`agent\` CLI 可用後再重試，或重新送出構想。`;
    insertMessage(
      projectId,
      "system",
      `對齊步驟未完成（${detail}）。未使用任何 mock／模板回覆。`,
      { type: "clarify", stage: "fallback" },
      runId
    );
  }

  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  finished = true;
  dirty = false;

  if (!message.trim()) {
    via = "error";
    message = resolveAgentReplyText(
      "",
      steps,
      "對齊 agent 沒有寫出 clarify.json／可用回覆。請重試構想，勿當成已對齊完成。"
    );
  } else {
    message = resolveAgentReplyText(message, steps, message);
  }

  if (isRunCancelled(runId)) return;
  const still = getProject(projectId);
  if (!still || still.status !== "awaiting_confirm") return;

  if (draftBuild || draftSkip) {
    const ab = projectAbVariant(still);
    const fallback = buildScopeFromIdea(idea, ab);
    const scope: ScopeSummary = {
      title: idea.slice(0, 40),
      build: draftBuild || fallback.build,
      skip: draftSkip || fallback.skip,
    };
    writeScopeFile(still, scope);
  }

  // Same bubble → final questions (SSE message update)
  updateMessage(progressMsgId, {
    body: message,
    activity: {
      type: "clarify",
      stage: "questions",
      via,
      live: false,
      steps: steps.map((s) => ({ text: s.text })),
      processed: steps.length,
    },
  });
  publish(projectId, "run_status", { runId, status: "awaiting_confirm", stage: "clarify" });
  publish(projectId, "message", { id: progressMsgId, runId, stage: "clarify_done", body: message });
  } finally {
    const cancelled = isRunCancelled(runId);
    finishCursorTurn(projectId, clarifyToken, { cancelled, runId });
  }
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
    expireStaleClaimsOn(db);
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
    return {
      runId: claimed.runId,
      awaitingConfirm: true,
      scope: buildScopeFromIdea(idea, projectAbVariant(getProject(projectId))),
      replay: true,
    };
  }
  return finishDecompose(projectId, claimed.runId, idea);
}

/** Close confirm gate so the visitor can edit the idea (US1 revise). */
export function reviseAwaitingConfirm(projectId: string) {
  const result = withDb((db) => {
    invalidateClaimOn(db, projectId, "revised");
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
    discardSteerForRun(projectId, result.runId);
    abortProjectDrain(projectId);
    insertMessage(projectId, "system", "已退回修正。請再說明構想或調整範圍後送出。");
    publish(projectId, "run_status", { runId: result.runId, status: "cancelled", reason: "revised" });
  }
  return result;
}

export function confirmRun(
  projectId: string,
  opts?: { onImplementDone?: () => void; actorId?: string | null }
) {
  const owner = (opts?.actorId || "").trim() || "anonymous";
  const claimed = withDb((db) => {
    expireStaleClaimsOn(db);
    if (hasActiveImplementClaimOn(db, projectId)) {
      rejectBusyOn(db, projectId);
      return { kind: "busy" as const };
    }
    const run = [...db.runs]
      .filter((r) => r.project_id === projectId && r.status === "awaiting_confirm")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!run || run.status !== "awaiting_confirm") {
      const running = db.runs.find(
        (r) => r.project_id === projectId && ["running", "queued"].includes(r.status)
      );
      if (running) {
        rejectBusyOn(db, projectId, running.id);
        return { kind: "busy" as const };
      }
      return { kind: "missing" as const };
    }

    const claim = claimImplementOn(db, projectId, run.id, owner);
    if (!claim.ok) return { kind: "busy" as const };

    run.status = "running";
    run.current_stage = "implement";
    const p = db.projects.find((x) => x.id === projectId);
    if (p) {
      p.status = "running";
      p.updated_at = now();
    }
    return { kind: "ok" as const, runId: run.id, workItemId: claim.workItemId, fence: claim.fence };
  });

  if (claimed.kind === "missing") throw new Error("no_awaiting_confirm");
  if (claimed.kind === "busy") {
    throw Object.assign(new Error("建置已在進行"), { code: "busy" });
  }

  publish(projectId, "run_status", { runId: claimed.runId, status: "running", stage: "implement" });
  void implementWithCursor(projectId, claimed.runId, {
    workItemId: claimed.workItemId,
    fence: claimed.fence,
  }).finally(() => {
    opts?.onImplementDone?.();
  });
  return { runId: claimed.runId };
}

function isRunCancelled(runId: string): boolean {
  const run = loadDb().runs.find((r) => r.id === runId);
  return run?.status === "cancelled";
}

async function implementWithCursor(
  projectId: string,
  runId: string,
  claim?: { workItemId: string; fence: number }
) {
  const project = getProject(projectId)!;
  const ac = new AbortController();
  runAbortControllers.set(runId, ac);
  const implementToken = beginCursorTurn(projectId, "implement", { runId });
  if (!implementToken) {
    runAbortControllers.delete(runId);
    throw Object.assign(new Error("建置已在進行"), { code: "busy" });
  }
  const workItemId = claim?.workItemId;
  const fence = claim?.fence;

  const fenceOk = () =>
    workItemId != null && fence != null ? fenceStillValid(workItemId, fence) : !isRunCancelled(runId);

  const commitTerminal = (
    mutate: (db: ReturnType<typeof loadDb>) => void,
    completeStatus: "done" | "failed" | "cancelled"
  ): boolean => {
    if (workItemId == null || fence == null) {
      withDb(mutate);
      return !isRunCancelled(runId);
    }
    return withDb((db) => {
      if (!assertFenceOn(db, workItemId, fence)) return false;
      mutate(db);
      completeClaimOn(db, workItemId, fence, completeStatus);
      return true;
    });
  };

  const readiness = getAssetPipelineReadiness();
  const abVariant = projectAbVariant(project);
  if (seedRichScaffoldIfNeeded(project)) {
    // Refresh project handle after scaffold seed
  }
  insertMessage(projectId, "alex", "開始實現。我會把可預覽、可操作的產品做出來。", { assetPipeline: readiness }, runId);

  const steps: { text: string }[] = [];
  let progressMsgId: string | null = null;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let dirty = false;

  const flushProgress = (force = false) => {
    if (!progressMsgId || steps.length === 0) return;
    if (!force && !dirty) return;
    dirty = false;
    updateMessage(progressMsgId, {
      body: `正在實現中…（${steps.length} steps）`,
      activity: {
        type: "implement",
        stage: "running",
        steps: steps.map((s) => ({ text: s.text })),
        processed: steps.length,
        live: true,
      },
    });
  };

  const scheduleFlush = () => {
    dirty = true;
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushProgress();
    }, 350);
  };

  const pushStep = (text: string) => {
    if (appendLiveStep(steps, text)) scheduleFlush();
  };

  // Live Preview: as soon as frontend/ exists, rebuild + hard-reload iframe during implement
  const livePreview = startLivePreviewBuilder({
    projectId,
    workspacePath: project.workspace_path,
    signal: ac.signal,
    debounceMs: 1600,
    onLog: (line) => pushStep(line.slice(0, 240)),
  });

  const mockAttempt = async (
    input: { attemptNo: number },
    onEvent: (e: RunnerEvent) => void,
    signal: AbortSignal
  ) => {
    onEvent({ type: "log", line: "開始準備 workspace" });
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
        message: "Simulated network failure during implement",
        retryable: true,
      };
    }

    const { files } = mockImplementWorkspace({
      workspacePath: project.workspace_path,
      idea: project.idea,
      projectId,
      abVariant,
    });
    const entries = Object.entries(files);
    const frontendEntries = entries.filter(([rel]) => rel.startsWith("frontend/"));
    const otherEntries = entries.filter(([rel]) => !rel.startsWith("frontend/"));

    const writeRel = async (rel: string, content: string) => {
      if (signal.aborted || isRunCancelled(runId)) return false;
      const full = assertInsideWorkspace(project.workspace_path, path.join(project.workspace_path, rel));
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
      onEvent({ type: "log", line: `寫入 ${rel}` });
      onEvent({ type: "heartbeat", at: new Date().toISOString(), source: "fs" });
      await sleep(120, signal);
      return true;
    };

    // HTML prototype first so Preview has content before Vite dist
    const protoHtml = mockPreviewPrototypeHtml(project);
    if (!(await writeRel("preview.html", protoHtml))) {
      return { ok: false as const, errorClass: "unknown" as const, message: "cancelled", retryable: false };
    }
    onEvent({ type: "log", line: "HTML prototype 已寫入，Preview 可先展示…" });
    await sleep(200, signal);

    // Then frontend so live Vite preview can take over
    for (const [rel, content] of frontendEntries) {
      if (!(await writeRel(rel, content))) {
        return { ok: false as const, errorClass: "unknown" as const, message: "cancelled", retryable: false };
      }
    }
    livePreview.requestBuild();
    onEvent({ type: "log", line: "frontend 已寫入，觸發 live preview…" });
    await sleep(2200, signal);

    for (const [rel, content] of otherEntries) {
      if (!(await writeRel(rel, content))) {
        return { ok: false as const, errorClass: "unknown" as const, message: "cancelled", retryable: false };
      }
    }
    livePreview.requestBuild();

    if (signal.aborted || isRunCancelled(runId)) {
      return { ok: false as const, errorClass: "unknown" as const, message: "cancelled", retryable: false };
    }

    onEvent({ type: "log", line: "補上視覺素材（網路／程式）…" });
    const media = await materializeMediaPlan(project.workspace_path, project.idea, {
      onLog: (line) => onEvent({ type: "log", line }),
    });
    for (const f of media.files) {
      registerAsset(
        projectId,
        f.filename,
        f.mediaType,
        f.source,
        f.path,
        f.filename,
        f.source === "code"
      );
    }
    onEvent({
      type: "log",
      line: media.files.length ? "視覺素材就緒" : "視覺素材略過，改由程式／網搜補",
    });

    onEvent({ type: "log", line: "npm install + build frontend…" });
    setPreviewData(projectId, buildPreviewSeed(project));
    const built = await buildFrontendApp(project.workspace_path, {
      onLog: (line) => onEvent({ type: "log", line }),
    });
    if (!built.ok) {
      onEvent({ type: "log", line: `Vite build failed: ${built.message}` });
      writePreviewHtmlIfMissing(getProject(projectId)!);
      return {
        ok: false as const,
        errorClass: "unknown" as const,
        message: built.message,
        retryable: true,
      };
    }
    onEvent({ type: "log", line: "frontend/dist ready" });
    publish(projectId, "preview", { rev: Date.now(), live: true, ok: true, reason: "mock_final" });
    await sleep(150, signal);
    if (signal.aborted || isRunCancelled(runId)) {
      return { ok: false as const, errorClass: "unknown" as const, message: "cancelled", retryable: false };
    }
    return { ok: true as const };
  };

  const onEvent = (e: RunnerEvent) => {
    if (e.type === "attempt_started") {
      if (workItemId != null && fence != null) renewLease(workItemId, fence, e.attemptNo);
      if (!fenceOk()) return;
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
      // Previous attempt bubble must leave "進行中" before opening a new one
      if (e.attemptNo > 1) {
        finalizeLiveImplementMessages(projectId, runId, {
          stage: "superseded",
          body: `第 ${e.attemptNo - 1} 次嘗試未完成，正在自動重試…`,
        });
      }
      steps.length = 0;
      pushStep(e.attemptNo > 1 ? `自動重試 #${e.attemptNo}` : "啟動實作");
      progressMsgId = insertMessage(
        projectId,
        "alex",
        e.attemptNo > 1 ? `偵測到問題，自動重試 #${e.attemptNo}…` : "正在實現中…",
        {
          type: "implement",
          stage: "running",
          attemptNo: e.attemptNo,
          steps: steps.map((s) => ({ text: s.text })),
          processed: steps.length,
          live: true,
        },
        runId
      );
      dirty = false;
    } else if (e.type === "log") {
      const humans = humanizeAgentOutput(e.line || "");
      if (humans.length) {
        for (const h of humans) pushStep(h);
      } else if (e.line?.trim()) {
        // Fallback: keep a short raw line if it isn't JSON noise
        const raw = e.line.trim();
        if (!raw.startsWith("{") && raw.length >= 3) pushStep(raw.slice(0, 240));
      }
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
      if (workItemId != null && fence != null) renewLease(workItemId, fence);
      if (!fenceOk()) return;
      withDb((db) => {
        for (const a of db.attempts) {
          if (a.run_id === runId && a.status === "running") a.heartbeat_at = e.at;
        }
      });
      publish(projectId, "attempt", e);
    } else {
      if (!fenceOk()) return;
      publish(projectId, "activity", e);
    }
  };

  // Seed media from free web stock (or SVG/code fallback). No Higgsfield / HF image APIs.
  pushStep("準備視覺素材…");
  flushProgress(true);
  const seededMedia = await materializeMediaPlan(project.workspace_path, project.idea, {
    onLog: (line) => pushStep(line.slice(0, 240)),
  });
  for (const f of seededMedia.files) {
    registerAsset(
      projectId,
      f.filename,
      f.mediaType,
      f.source,
      f.path,
      f.filename,
      f.source === "code"
    );
  }
  if (seededMedia.files.length) pushStep(`視覺素材 ${seededMedia.files.length} 件就緒`);

  const resuming = hasWorkspaceProduct(project.workspace_path);
  const abPrompt = qualityAbPromptBlock(abVariant);
  const taskPrompt = [
    resuming
      ? `RESUME (do not start over): workspace already has real frontend/ + backend/ for: ${project.idea}`
      : `Implement the COMPLETE PRODUCT for this idea (not a todo list unless the idea is literally a todo app): ${project.idea}`,
    resuming
      ? `Keep existing files. Finish missing flows, fix build errors, wire API. Do NOT wipe or re-scaffold from zero.`
      : stackPolicyForPrompt(ideaBaseFromProject(project), collectClarifications(projectId)),
    abPrompt,
    `USER-FACING NOTES (chat/progress): describe outcomes (可預覽、流程、資料留存). Never boast about languages/frameworks unless the user asked.`,
    `Required deliverables (in this order, same session):`,
    `0) RESEARCH FIRST (before any preview.html) — study 2–4 mainstream / category-leading products similar to THIS idea (real sites or well-known product UIs). Write findings to .relay/presentation-research.md with: references (name + URL if known), layout patterns (hero, nav, sections, forms, proof), **desktop vs mobile (H5) layout differences**, visual density / typography / motion cues, and 3–6 concrete presentation decisions you will copy or adapt. Do NOT invent a bare form-on-white or generic card grid without this step.`,
    `1) Then write root preview.html — a self-contained interactive HTML prototype that IMPLEMENTS those research decisions (inline CSS/JS OK; must use assets/ from the media plan). Quality bar: first viewport should feel like a credible product landing/app surface (brand presence, real imagery/video if provided, clear hierarchy, intentional motion 2–3 places). Avoid toy/demo sparseness. Relay Preview shows this until frontend/dist exists; interim only, not the final product.`,
    `2) Then frontend/ — Vite + React + TypeScript product UI matching the idea end-to-end AND carrying forward the same presentation quality from research + preview.html (forms, lists, game loop, checkout, etc.).`,
    `3) backend/ — Node.js + Express API with real persistence (file/SQLite ok for MVP). UI must call this API for create/read of core data — not localStorage-only.`,
    `4) cd frontend && npm install && npm run build must succeed (Relay Preview prefers frontend/dist over preview.html).`,
    `5) cd backend && npm install && npm start must succeed. Listen on process.env.PORT (Relay allocates a per-project port and proxies /api/projects/:id/backend). Do NOT hardcode 8787.`,
    `6) Keep scope.md in sync.`,
    `7) Domain logic must match THIS idea — replace scaffold stubs with real flows.`,
    `8) Frontend API base: if window path is /api/projects/:id/app/*, fetch /api/projects/:id/backend/... (Relay HTTPS proxy). Attach header x-relay-share from window.__RELAY_SHARE__ when present. Do NOT hardcode http://127.0.0.1:8787 in production builds — mixed content blanks Preview.`,
    `9) RESPONSIVE Web + H5 (mandatory — Relay Preview toggles desktop ↔ ~390px mobile):`,
    `   - Include <meta name="viewport" content="width=device-width, initial-scale=1"> on every HTML entry.`,
    `   - Layout MUST work at both ~1280px desktop and ~390px mobile: no horizontal scroll, no clipped text/buttons, no fixed desktop-only widths that overflow the phone frame.`,
    `   - Use fluid width (%, max-width, flex/grid wrap) + CSS breakpoints (e.g. @media (max-width: 768px)); stack columns on small screens; hero/images scale with object-fit; nav collapses or wraps.`,
    `   - Touch targets ≥44px on mobile; forms and CTAs usable in the narrow column; avoid hover-only critical actions.`,
    `   - Self-check before finish: mentally (or via CSS) verify both desktop and H5; fix overflow/overlap if either fails.`,
    `10) After build, Relay will open Preview in a real browser (desktop + ~390 H5), screenshot, and flag overflow/empty/error. If issues are found you will get a remediation turn — fix them in frontend/ (and preview.html if still used). Prefer using browser/computer-use tools yourself when available before stopping.`,
    mediaPlanPromptBlock(seededMedia.plan, seededMedia.files),
    `Session: this project is bound to one Cursor chat — continue that thread when possible. Context files: .relay/chat-history.md and .relay/context.md.`,
  ]
    .filter(Boolean)
    .join("\n");

  const implementHardTimeoutMs =
    abVariant === "process" ? Math.max(config.hardTimeoutMs, 1_500_000) : config.hardTimeoutMs;

  let chatIdForRun: string | null = null;
  try {
    if (!config.mockCursor) {
      chatIdForRun = await ensureProjectCursorChat(projectId);
      writeRelayAgentContext(projectId);
      pushStep(`Cursor session ${chatIdForRun.slice(0, 8)}…`);
    }
  } catch (e) {
    pushStep(`Cursor session 建立失敗：${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const result = await runWithRetry(
      {
        runId,
        projectId,
        workspacePath: project.workspace_path,
        prompt: taskPrompt,
        chatId: chatIdForRun,
        heartbeatTimeoutMs: config.heartbeatTimeoutMs,
        hardTimeoutMs: implementHardTimeoutMs,
      },
      onEvent,
      {
        maxAttempts: config.maxAttempts,
        backoffMs: [400, 800, 1200],
        signal: ac.signal,
        executeAttempt: config.mockCursor
          ? (input, ev, signal) => mockAttempt(input, ev, signal)
          : (input, ev, signal) => runProjectCursorAttempt(projectId, input, ev, signal),
      }
    );

    if (isRunCancelled(runId) || (!result.ok && result.message === "cancelled")) {
      finalizeLiveImplementMessages(projectId, runId, { stage: "cancelled" });
      insertMessage(projectId, "system", "已取消執行。先前可用預覽已保留（若有）。", undefined, runId);
      publish(projectId, "run_status", { runId, status: "cancelled" });
      if (workItemId != null && fence != null) {
        withDb((db) => {
          if (assertFenceOn(db, workItemId, fence)) completeClaimOn(db, workItemId, fence, "cancelled");
        });
      }
      return;
    }
    if (!fenceOk()) {
      if (workItemId != null && fence != null) assertFenceOrReject(workItemId, fence);
      finalizeLiveImplementMessages(projectId, runId, { stage: "superseded" });
      return;
    }

    if (result.ok) {
      if (workItemId != null && fence != null && !assertFenceOrReject(workItemId, fence)) return;
      // Keep run=running until Vite build + project ready (avoid project/run status desync)
      withDb((db) => {
        if (workItemId != null && fence != null && !assertFenceOn(db, workItemId, fence)) return;
        const r = db.runs.find((x) => x.id === runId);
        if (!r || r.status === "cancelled") return;
        r.current_stage = "polish";
      });
      if (!fenceOk()) {
        if (workItemId != null && fence != null) assertFenceOrReject(workItemId, fence);
        return;
      }
      publish(projectId, "run_status", { runId, status: "running", stage: "polish" });
      // After Cursor success, register any assets/ files (A7)
      const proj = getProject(projectId)!;
      const assetsDir = path.join(proj.workspace_path, "assets");
      if (fs.existsSync(assetsDir)) {
        for (const name of fs.readdirSync(assetsDir)) {
          if (!/\.(png|jpe?g|gif|webp|svg|mp4|webm)$/i.test(name)) continue;
          if (name === "MEDIA_PLAN.json") continue;
          const full = path.join(assetsDir, name);
          const st = fs.statSync(full);
          const likelyMock = st.size < 200;
          const mediaType = /\.(mp4|webm)$/i.test(name)
            ? "video"
            : /\.svg$/i.test(name)
              ? "image"
              : "image";
          registerAsset(
            projectId,
            name,
            mediaType,
            likelyMock ? "system" : "web",
            full,
            "workspace asset",
            likelyMock
          );
        }
      }
      // Build Vite React app; Preview serves frontend/dist
      pushStep("建置可預覽產品…");
      flushProgress(true);
      const built = await buildFrontendApp(proj.workspace_path, {
        onLog: (line) => pushStep(line.slice(0, 240)),
      });
      // Preview readiness is a protected visible result — assert fence before publish.
      if (workItemId != null && fence != null && !assertFenceOrReject(workItemId, fence)) return;
      if (!built.ok) {
        setPreviewData(projectId, buildPreviewSeed(proj));
        const wroteFallback = writePreviewHtmlIfMissing(getProject(projectId)!);
        insertMessage(
          projectId,
          "system",
          wroteFallback
            ? `產品建置未完成（${built.message}），已改用可預覽原型。可稍後重試。`
            : `產品建置未完成（${built.message}），仍顯示既有預覽原型。可稍後重試。`,
          { type: "build", status: "failed", logTail: built.log.slice(-2000) },
          runId
        );
      } else {
        setPreviewData(projectId, buildPreviewSeed(proj));
        pushStep("正式預覽就緒");
      }
      // Reload Express so Preview hits routes Cursor just wrote (avoid stale /health-only process).
      try {
        pushStep("啟動／更新資料服務…");
        flushProgress(true);
        await ensureProjectBackend(projectId, { forceRestart: true });
        pushStep("資料服務就緒");
      } catch (e) {
        pushStep(`資料服務未就緒：${e instanceof Error ? e.message : String(e)}`);
      }

      // A/B gate: score quality; one remediation pass if below bar
      let builtFinal = built;
      let qualityScore = scoreProjectWorkspace(proj.workspace_path);
      try {
        const relayDir = path.join(proj.workspace_path, ".relay");
        fs.mkdirSync(relayDir, { recursive: true });
        fs.writeFileSync(
          path.join(relayDir, "quality-score.json"),
          JSON.stringify({ abVariant, ...qualityScore, at: now() }, null, 2)
        );
      } catch {
        /* ignore */
      }
      if (abVariant === "gate" && !qualityScore.passGate && !config.mockCursor && !ac.signal.aborted) {
        pushStep(
          `品質閘門未過（${qualityScore.total}/20）— 補強呈現與區塊…`
        );
        flushProgress(true);
        const gaps: string[] = [];
        if (qualityScore.research < 2) gaps.push("write/expand .relay/presentation-research.md with references + decisions");
        if (qualityScore.structure < 3) {
          gaps.push("add nav/hero/≥3 sections/footer + empty/success/error states");
        }
        if (qualityScore.media < 2) gaps.push("wire assets/* into the UI (hero + supporting stills/video)");
        if (qualityScore.polish < 1) gaps.push("raise visual polish (fonts, motion, non-toy layout)");
        const remPrompt = [
          `QUALITY GATE REMEDIATION for: ${project.idea}`,
          `Current score ${qualityScore.total}/20 (need pass). Fix ONLY these gaps:`,
          ...gaps.map((g, i) => `${i + 1}. ${g}`),
          `Keep existing product flows. Do not delete working API wiring.`,
          qualityAbPromptBlock("gate"),
        ].join("\n");
        await runWithRetry(
          {
            runId: `${runId}:gate`,
            projectId,
            workspacePath: proj.workspace_path,
            prompt: remPrompt,
            chatId: chatIdForRun,
            heartbeatTimeoutMs: config.heartbeatTimeoutMs,
            hardTimeoutMs: Math.min(implementHardTimeoutMs, 600_000),
          },
          onEvent,
          {
            maxAttempts: 1,
            backoffMs: [400],
            signal: ac.signal,
            executeAttempt: (input, ev, signal) => runProjectCursorAttempt(projectId, input, ev, signal),
          }
        );
        builtFinal = await buildFrontendApp(proj.workspace_path, {
          onLog: (line) => pushStep(line.slice(0, 240)),
        });
        if (builtFinal.ok) {
          setPreviewData(projectId, buildPreviewSeed(getProject(projectId)!));
          pushStep("補強後預覽就緒");
        }
        try {
          await ensureProjectBackend(projectId, { forceRestart: true });
        } catch {
          /* ignore */
        }
        qualityScore = scoreProjectWorkspace(proj.workspace_path);
        try {
          fs.writeFileSync(
            path.join(proj.workspace_path, ".relay", "quality-score.json"),
            JSON.stringify({ abVariant, ...qualityScore, remediated: true, at: now() }, null, 2)
          );
        } catch {
          /* ignore */
        }
        pushStep(
          qualityScore.passGate
            ? `品質閘門通過（${qualityScore.total}/20）`
            : `品質仍偏低（${qualityScore.total}/20），先交付現況`
        );
      }

      // Browser / computer-use QA: real Chromium against Preview (Web + H5)
      if (builtFinal.ok && uiQaEnabled() && !ac.signal.aborted) {
        pushStep("瀏覽器檢查 Preview（Web／H5）…");
        flushProgress(true);
        try {
          let qaReport = await runPreviewUiQa({
            projectId,
            shareToken: proj.share_token,
            workspacePath: proj.workspace_path,
            signal: ac.signal,
          });
          if (qaReport.skipped) {
            pushStep(`瀏覽器檢查略過：${qaReport.skipped}`);
          } else if (!uiQaNeedsRemediation(qaReport)) {
            pushStep(
              qaReport.ok
                ? "瀏覽器檢查通過（桌面＋H5）"
                : `瀏覽器檢查有基礎設施問題（${qaReport.issues.map((i) => i.code).join(", ") || "unknown"}），先交付`
            );
          } else if (!config.mockCursor) {
            pushStep(`發現 ${qaReport.issues.length} 個版面問題，請 Cursor 修復…`);
            flushProgress(true);
            const fixPrompt = formatUiQaRemediationPrompt(qaReport, project.idea);
            await runWithRetry(
              {
                runId: `${runId}:uiqa`,
                projectId,
                workspacePath: proj.workspace_path,
                prompt: fixPrompt,
                chatId: chatIdForRun,
                heartbeatTimeoutMs: config.heartbeatTimeoutMs,
                hardTimeoutMs: Math.min(implementHardTimeoutMs, 600_000),
              },
              onEvent,
              {
                maxAttempts: 1,
                backoffMs: [400],
                signal: ac.signal,
                executeAttempt: (input, ev, signal) =>
                  runProjectCursorAttempt(projectId, input, ev, signal),
              }
            );
            builtFinal = await buildFrontendApp(proj.workspace_path, {
              onLog: (line) => pushStep(line.slice(0, 240)),
            });
            if (builtFinal.ok) {
              setPreviewData(projectId, buildPreviewSeed(getProject(projectId)!));
              pushStep("修復後重建完成，重新檢查…");
              try {
                await ensureProjectBackend(projectId, { forceRestart: true });
              } catch {
                /* ignore */
              }
              qaReport = await runPreviewUiQa({
                projectId,
                shareToken: getProject(projectId)!.share_token,
                workspacePath: proj.workspace_path,
                signal: ac.signal,
              });
              pushStep(
                uiQaNeedsRemediation(qaReport)
                  ? `瀏覽器複檢仍有 ${qaReport.issues.length} 項，先交付現況（見 .relay/ui-qa.md）`
                  : "瀏覽器複檢通過（桌面＋H5）"
              );
            } else {
              pushStep(`修復後建置失敗：${builtFinal.message}`);
            }
          } else {
            pushStep(`瀏覽器檢查發現 ${qaReport.issues.length} 項（mock 略過修復）`);
          }
        } catch (e) {
          pushStep(`瀏覽器檢查失敗：${e instanceof Error ? e.message : String(e)}`);
        }
      }

      if (!fenceOk()) {
        if (workItemId != null && fence != null) assertFenceOrReject(workItemId, fence);
        return;
      }
      const accepted = commitTerminal((db) => {
        const r = db.runs.find((x) => x.id === runId);
        if (!r || r.status === "cancelled") return;
        r.status = "succeeded";
        r.current_stage = "done";
        r.finished_at = now();
        const p = db.projects.find((x) => x.id === projectId);
        if (p) {
          p.status = "ready";
          p.updated_at = now();
        }
      }, "done");
      if (!accepted) return;
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      pushStep("實作完成，已更新 Preview");
      flushProgress(true);
      {
        const finalSteps = (steps.length ? steps : [{ text: "已完成實作並更新 Preview。" }]).map((s) => ({
          text: s.text,
        }));
        const doneBody = builtFinal.ok
          ? "實現完成。右側 Preview 可操作；Code／Assets 也可檢視。"
          : "實現完成，但正式建置尚有問題，Preview 先用原型。可稍後重試。";
        if (progressMsgId) {
          updateMessage(progressMsgId, {
            body: doneBody,
            activity: {
              type: "implement",
              stage: "done",
              steps: finalSteps,
              processed: finalSteps.length,
              version: "Version 1 · MVP",
              live: false,
            },
          });
          finalizeLiveImplementMessages(projectId, runId, {
            stage: "superseded",
            excludeMessageId: progressMsgId,
          });
        } else {
          insertMessage(projectId, "alex", doneBody, {
            type: "implement",
            stage: "done",
            steps: finalSteps,
            processed: finalSteps.length,
            version: "Version 1 · MVP",
          }, runId);
          finalizeLiveImplementMessages(projectId, runId, { stage: "done" });
        }
      }
      publish(projectId, "run_status", { runId, status: "succeeded", stage: "done" });
      publish(projectId, "preview", { rev: Date.now() });
    } else {
      if (!fenceOk()) return;
      const accepted = commitTerminal((db) => {
        const r = db.runs.find((x) => x.id === runId);
        if (!r || r.status === "cancelled") return;
        r.status = "failed";
        r.error_summary = result.message;
        r.finished_at = now();
        const p = db.projects.find((x) => x.id === projectId);
        if (p) {
          p.status = "failed";
          p.updated_at = now();
        }
      }, "failed");
      if (!accepted) return;
      finalizeLiveImplementMessages(projectId, runId, {
        stage: "failed",
        body: `實作未完成：${result.message}`,
      });
      const partial = hasWorkspaceProduct(project.workspace_path);
      insertMessage(
        projectId,
        "system",
        partial
          ? `實現中斷：${result.message}。現有程式碼已保留，點「接續建置」會從 workspace 繼續，不會重頭對齊。`
          : `實現失敗：${result.message}`,
        undefined,
        runId
      );
      publish(projectId, "run_status", { runId, status: "failed", error: result.message });
    }
  } catch (e) {
    if (isRunCancelled(runId) || !fenceOk()) return;
    const message = e instanceof Error ? e.message : String(e);
    const accepted = commitTerminal((db) => {
      const r = db.runs.find((x) => x.id === runId);
      if (!r || r.status === "cancelled") return;
      r.status = "failed";
      r.error_summary = message;
      r.finished_at = now();
      const p = db.projects.find((x) => x.id === projectId);
      if (p) {
        p.status = "failed";
        p.updated_at = now();
      }
    }, "failed");
    if (!accepted) return;
    finalizeLiveImplementMessages(projectId, runId, {
      stage: "failed",
      body: `實作未完成：${message}`,
    });
    const partial = hasWorkspaceProduct(getProject(projectId)?.workspace_path || "");
    if (partial) {
      insertMessage(
        projectId,
        "system",
        `實現中斷：${message}。現有程式碼已保留，點「接續建置」會從 workspace 繼續。`,
        undefined,
        runId
      );
    }
    publish(projectId, "error", { message });
  } finally {
    livePreview.stop();
    runAbortControllers.delete(runId);
    const cancelled = isRunCancelled(runId) || ac.signal.aborted;
    const failed = getProject(projectId)?.status === "failed";
    finishCursorTurn(projectId, implementToken, {
      cancelled,
      skipDrain: failed && !cancelled,
      runId,
    });
  }
}

function registerAsset(
  projectId: string,
  filename: string,
  mediaType: string,
  source: string,
  filePath: string,
  prompt?: string,
  mock?: boolean
) {
  withDb((db) => {
    const i = db.assets.findIndex((a) => a.project_id === projectId && a.filename === filename);
    const row: Asset = {
      id: ulid(),
      project_id: projectId,
      filename,
      media_type: mediaType,
      source,
      prompt: prompt ?? null,
      path: filePath,
      mock: Boolean(mock),
      created_at: now(),
    };
    if (i >= 0) db.assets[i] = row;
    else db.assets.push(row);
  });
}

type PreviewKind = "ecommerce" | "landing" | "portfolio" | "booking" | "todo" | "game" | "app";

function detectPreviewKind(idea: string): PreviewKind {
  return detectMediaKind(idea);
}

function productTitle(project: Project): string {
  const base = ideaBaseFromProject(project) || project.title || "App";
  return base.replace(/\n/g, " ").replace(/^幫我做(一個|個)?/, "").trim().slice(0, 40) || project.title || "App";
}

function assetFileUrl(project: Project, filename: string) {
  return `/api/projects/${project.id}/assets/file?name=${encodeURIComponent(filename)}&share=${encodeURIComponent(project.share_token)}`;
}

function pickHeroFilename(project: Project): string {
  const assetsDir = path.join(project.workspace_path, "assets");
  const prefer = ["hero.jpg", "hero.png", "hero.svg", "hero.mp4"];
  for (const name of prefer) {
    const full = path.join(assetsDir, name);
    if (fs.existsSync(full) && fs.statSync(full).size > 64) return name;
  }
  if (fs.existsSync(assetsDir)) {
    const first = fs
      .readdirSync(assetsDir)
      .find((n) => /\.(png|jpe?g|gif|webp|svg)$/i.test(n) && n !== "MEDIA_PLAN.json");
    if (first) return first;
  }
  return "hero.jpg";
}

function listAssetNames(project: Project, re: RegExp): string[] {
  const assetsDir = path.join(project.workspace_path, "assets");
  if (!fs.existsSync(assetsDir)) return [];
  return fs
    .readdirSync(assetsDir)
    .filter((n) => re.test(n))
    .sort();
}

function buildPreviewSeed(project: Project) {
  const kind = detectPreviewKind(project.idea || project.title);
  const title = productTitle(project);
  const heroName = pickHeroFilename(project);
  const hero = assetFileUrl(project, heroName);
  if (kind === "ecommerce") {
    const products = listAssetNames(project, /^product-\d+\.(jpe?g|png|svg|webp)$/i).map((filename, i) => ({
      id: String(i + 1),
      name: i === 0 ? title.slice(0, 24) || "主打商品" : `款式 ${i + 1}`,
      price: 1290 + i * 200,
      image: assetFileUrl(project, filename),
      inCart: false,
    }));
    return {
      kind,
      title,
      hero,
      products:
        products.length > 0
          ? products
          : [{ id: "1", name: title.slice(0, 24) || "主打商品", price: 1290, image: hero, inCart: false }],
      cart: [] as string[],
    };
  }
  if (kind === "landing") {
    return { kind, title, hero, email: "", joined: false };
  }
  if (kind === "portfolio") {
    const works = listAssetNames(project, /^work-\d+\.(jpe?g|png|svg|webp)$/i).map((filename, i) => ({
      id: String(i + 1),
      name: `作品 ${i + 1}`,
      note: "2025",
      thumb: assetFileUrl(project, filename),
    }));
    return {
      kind,
      title,
      hero,
      works:
        works.length > 0
          ? works
          : [
              { id: "1", name: "作品 1", note: "2025", thumb: hero },
              { id: "2", name: "作品 2", note: "2024", thumb: hero },
            ],
    };
  }
  if (kind === "booking") {
    return { kind, title, hero, name: "", slot: "", bookings: [] as { name: string; slot: string }[] };
  }
  if (kind === "todo") {
    return {
      kind: "todo" as const,
      title,
      hero,
      todos: [
        { id: "1", title: "第一件事", done: true },
        { id: "2", title: "下一件事", done: false },
      ],
    };
  }
  if (kind === "game") {
    return {
      kind: "game" as const,
      title,
      hero,
      score: 0,
      best: 0,
      shots: 0,
      theme: /投籃|籃球|basket/i.test(project.idea || "") ? "basketball" : "arcade",
    };
  }
  return {
    kind: "app" as const,
    title,
    hero,
    blurb: ideaBaseFromProject(project).slice(0, 160),
    taps: 0,
    notes: [] as string[],
  };
}

function hasRootPreviewHtml(workspacePath: string): boolean {
  return fs.existsSync(path.join(workspacePath, "preview.html"));
}

function writePreviewHtml(project: Project) {
  const kind = detectPreviewKind(project.idea || "");
  const html =
    kind === "ecommerce"
      ? ecommercePreviewHtml(project)
      : kind === "landing"
        ? landingPreviewHtml(project)
        : kind === "portfolio"
          ? portfolioPreviewHtml(project)
          : kind === "booking"
            ? bookingPreviewHtml(project)
            : kind === "todo"
              ? todoPreviewHtml(project)
              : kind === "game"
                ? gamePreviewHtml(project)
                : appPreviewHtml(project);
  fs.writeFileSync(path.join(project.workspace_path, "preview.html"), html);
}

/** Only write Relay kind shell when Cursor/mock never left a prototype. */
function writePreviewHtmlIfMissing(project: Project): boolean {
  if (hasRootPreviewHtml(project.workspace_path)) return false;
  writePreviewHtml(project);
  return true;
}

/** Mock / early path: idea-titled self-contained HTML prototype. */
function mockPreviewPrototypeHtml(project: Project): string {
  const title = escapeHtml(project.title || "Preview");
  const idea = escapeHtml(project.idea || project.title || "");
  return `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title}</title>
<style>
body{font-family:ui-sans-serif,system-ui,sans-serif;margin:0;background:#fafafa;color:#111}
header{padding:28px 20px 12px;border-bottom:1px solid #e5e5e5;background:#fff}
h1{font-size:22px;margin:0 0 8px;letter-spacing:-0.02em}
p{margin:0;color:#525252;font-size:14px;line-height:1.5;max-width:40rem}
main{padding:20px;display:grid;gap:12px}
.card{background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:16px}
.card h2{font-size:14px;margin:0 0 8px}
.card p{font-size:13px}
.btn{display:inline-block;margin-top:12px;padding:8px 14px;border-radius:8px;border:1px solid #171717;background:#171717;color:#fff;font-size:13px;cursor:pointer}
.note{font-size:12px;color:#a3a3a3;margin-top:8px}
</style></head><body>
<header><h1>${title}</h1><p>${idea}</p></header>
<main>
  <div class="card">
    <h2>HTML prototype</h2>
    <p>這是依構想先寫的可預覽原型。完整產品建置完成後，Preview 會自動切換。</p>
    <button type="button" class="btn" id="ping">試一下互動</button>
    <p class="note" id="out"></p>
  </div>
</main>
<script>
document.getElementById("ping")?.addEventListener("click",()=>{
  const el=document.getElementById("out");
  if(el) el.textContent="原型互動 OK · "+new Date().toLocaleTimeString();
});
</script>
</body></html>`;
}

/**
 * Ensure a preview.html exists when there is no Vite dist / React app yet.
 * Never overwrite an existing Cursor/mock prototype.
 */
export function ensurePreviewMatchesIdea(projectId: string) {
  const project = getProject(projectId);
  if (!project) return;
  if (hasFrontendDist(project.workspace_path)) return;
  if (fs.existsSync(path.join(project.workspace_path, "frontend", "src", "App.tsx"))) return;
  if (hasRootPreviewHtml(project.workspace_path)) return;
  setPreviewData(projectId, buildPreviewSeed(project));
  writePreviewHtml(getProject(projectId)!);
}

function sharedPreviewCss() {
  return `body{font-family:ui-sans-serif,system-ui,sans-serif;margin:0;background:#fff;color:#111}
img.hero{width:100%;max-height:220px;object-fit:cover;background:#f5f5f5;display:block}
header,section,footer{padding:14px 16px}
h1{font-size:20px;margin:0 0 6px}
p.muted{color:#737373;font-size:13px;margin:0}
button{border:0;background:#111;color:#fff;border-radius:10px;padding:10px 12px;font-weight:600;cursor:pointer}
input,select{border:1px solid #e5e5e5;border-radius:10px;padding:10px;width:100%;box-sizing:border-box}
.card{border:1px solid #eee;border-radius:14px;padding:12px;margin-top:10px}
.row{display:flex;gap:10px;align-items:center;justify-content:space-between}`;
}

/** Opaque-iframe safe API via parent postMessage bridge (decision 2B). */
function previewBoot(projectId: string, renderJs: string) {
  return `<script>
function relayApi(path, options){
  options=options||{};
  return new Promise(function(resolve,reject){
    var id='r'+Math.random().toString(36).slice(2);
    function onMsg(ev){
      var d=ev.data; if(!d||d.type!=='relay-preview-result'||d.id!==id) return;
      window.removeEventListener('message', onMsg);
      if(d.ok) resolve(d.body); else reject(new Error(d.error||'fail'));
    }
    window.addEventListener('message', onMsg);
    parent.postMessage({type:'relay-preview-request',id:id,projectId:'${projectId}',path:path,method:options.method||'GET',body:options.body||null},'*');
  });
}
async function load(){var data=await relayApi('/api/projects/${projectId}/preview-data');window.__data=data;render(data)}
async function save(data){await relayApi('/api/projects/${projectId}/preview-data',{method:'PUT',body:data});render(data)}
function render(data){${renderJs}}
load();
</script>`;
}

function ecommercePreviewHtml(project: Project) {
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(project.title)}</title><style>${sharedPreviewCss()}
.price{font-weight:700}</style></head><body>
<img class="hero" id="hero" alt="product"/>
<header><h1 id="title"></h1><p class="muted">簡易電商 Demo · persisted</p></header>
<section id="list"></section>
<footer><p class="muted">Cart: <span id="cartCount">0</span></p></footer>
${previewBoot(
  project.id,
  `document.getElementById('title').textContent=data.title||'商店';
document.getElementById('hero').src=data.hero||'';
document.getElementById('cartCount').textContent=(data.cart||[]).length;
const list=document.getElementById('list');list.innerHTML='';
(data.products||[]).forEach(p=>{const el=document.createElement('div');el.className='card row';
el.innerHTML='<div><strong></strong><div class="price"></div></div><button type="button"></button>';
el.querySelector('strong').textContent=p.name;el.querySelector('.price').textContent='$'+p.price;
const btn=el.querySelector('button');btn.textContent=(data.cart||[]).includes(p.id)?'已加入':'加入購物車';
btn.onclick=async()=>{data.cart=data.cart||[];if(!data.cart.includes(p.id))data.cart.push(p.id);await save(data)};
list.appendChild(el);});`
)}</body></html>`;
}

function landingPreviewHtml(project: Project) {
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(project.title)}</title><style>${sharedPreviewCss()}</style></head><body>
<img class="hero" id="hero" alt="hero"/>
<header><h1 id="title"></h1><p class="muted">更快把想法做成可點的產品頁</p></header>
<section class="card"><label class="muted">Email</label><input id="email" type="email" placeholder="you@example.com"/><p style="margin-top:10px"><button id="cta" type="button">Get early access</button></p><p class="muted" id="msg"></p></section>
${previewBoot(
  project.id,
  `document.getElementById('title').textContent=data.title||'Landing';
document.getElementById('hero').src=data.hero||'';
document.getElementById('email').value=data.email||'';
document.getElementById('msg').textContent=data.joined?'已登記，謝謝！':'';
document.getElementById('cta').onclick=async()=>{data.email=document.getElementById('email').value.trim();data.joined=true;await save(data)};`
)}</body></html>`;
}

function portfolioPreviewHtml(project: Project) {
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(project.title)}</title><style>${sharedPreviewCss()}
.card.selected{border-color:#111;background:#fafafa}
.detail{margin-top:12px;padding:12px;border:1px dashed #e5e5e5;border-radius:12px;min-height:48px}</style></head><body>
<img class="hero" id="hero" alt="cover"/>
<header><h1 id="title"></h1><p class="muted">精選作品 · 點一下切換詳情</p></header>
<section id="list"></section>
<section class="detail" id="detail">選擇一件作品</section>
${previewBoot(
  project.id,
  `document.getElementById('title').textContent=data.title||'Portfolio';
document.getElementById('hero').src=data.hero||'';
if(!data.selectedWorkId && data.works&&data.works[0]) data.selectedWorkId=data.works[0].id;
const list=document.getElementById('list');list.innerHTML='';
(data.works||[]).forEach(w=>{const el=document.createElement('button');el.type='button';el.className='card row'+(data.selectedWorkId===w.id?' selected':'');
el.innerHTML='<strong></strong><span class="muted"></span>';el.querySelector('strong').textContent=w.name;el.querySelector('span').textContent=w.note;
el.onclick=async()=>{data.selectedWorkId=w.id;await save(data)};list.appendChild(el);});
const sel=(data.works||[]).find(w=>w.id===data.selectedWorkId);document.getElementById('detail').textContent=sel?('正在查看：'+sel.name+'（'+sel.note+'）'):'選擇一件作品';`
)}</body></html>`;
}

function bookingPreviewHtml(project: Project) {
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(project.title)}</title><style>${sharedPreviewCss()}</style></head><body>
<img class="hero" id="hero" alt="venue"/>
<header><h1 id="title"></h1><p class="muted">預約／表單 · persisted</p></header>
<section class="card"><input id="name" placeholder="姓名"/><p style="height:8px"></p><select id="slot"><option>週五 19:00</option><option>週六 12:00</option><option>週日 15:00</option></select><p style="margin-top:10px"><button id="book" type="button">送出預約</button></p></section>
<section id="list"></section>
${previewBoot(
  project.id,
  `document.getElementById('title').textContent=data.title||'預約';
document.getElementById('hero').src=data.hero||'';
const list=document.getElementById('list');list.innerHTML='';
(data.bookings||[]).forEach(b=>{const el=document.createElement('div');el.className='card';el.textContent=b.name+' · '+b.slot;list.appendChild(el);});
document.getElementById('book').onclick=async()=>{const name=document.getElementById('name').value.trim();const slot=document.getElementById('slot').value;if(!name)return;data.bookings=data.bookings||[];data.bookings.push({name,slot});await save(data)};`
)}</body></html>`;
}

function todoPreviewHtml(project: Project) {
  return `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(project.title)}</title>
<style>
${sharedPreviewCss()}
.todo{display:flex;gap:10px;align-items:center;padding:12px 10px;border-radius:12px}
.todo:hover{background:#fafafa}
.todo.done span{color:#737373;text-decoration:line-through}
footer{display:flex;gap:8px;border-top:1px solid #eee;background:#fafafa}
input[type=text]{flex:1}
</style></head><body>
<img class="hero" id="hero" alt="" style="max-height:120px"/>
<header><h1 id="title">Loading…</h1><span class="muted">todo · persisted</span></header>
<main id="list" style="padding:8px"></main>
<footer style="padding:10px">
  <input id="new" type="text" placeholder="新增一筆…"/>
  <button id="add">Add</button>
</footer>
${previewBoot(
  project.id,
  `document.getElementById('title').textContent=data.title||'待辦';
document.getElementById('hero').src=data.hero||'';
const list=document.getElementById('list');list.innerHTML='';
(data.todos||[]).forEach(t=>{const row=document.createElement('label');row.className='todo'+(t.done?' done':'');
row.innerHTML='<input type="checkbox"/><span></span>';row.querySelector('span').textContent=t.title;row.querySelector('input').checked=!!t.done;
row.querySelector('input').onchange=async(e)=>{t.done=e.target.checked;await save(data)};list.appendChild(row);});
document.getElementById('add').onclick=async()=>{const input=document.getElementById('new');const title=input.value.trim();if(!title)return;
data.todos=data.todos||[];data.todos.push({id:String(Date.now()),title,done:false});input.value='';await save(data)};`
)}</body></html>`;
}

/** Playable mini-game shell — Preview must be the product, not a todo list. */
function gamePreviewHtml(project: Project) {
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(project.title)}</title>
<style>
${sharedPreviewCss()}
body{background:linear-gradient(180deg,#0f172a 0%,#1e293b 55%,#334155 100%);color:#f8fafc;min-height:100vh}
header{display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
.muted{color:#94a3b8!important}
.board{margin:8px 16px 16px;border-radius:16px;overflow:hidden;border:1px solid #334155;background:#020617;position:relative}
canvas{display:block;width:100%;height:360px;touch-action:none;cursor:crosshair}
.hud{display:flex;gap:16px;font-size:13px;font-weight:600}
.hint{padding:0 16px 16px;font-size:13px;color:#94a3b8}
button.ghost{background:#f8fafc;color:#0f172a}
</style></head><body>
<header>
  <div><h1 id="title"></h1><p class="muted" id="subtitle">點擊／拖曳瞄準後放開投籃 · 分數會留下</p></div>
  <div class="hud"><span>得分 <b id="score">0</b></span><span>最佳 <b id="best">0</b></span><span>出手 <b id="shots">0</b></span></div>
</header>
<div class="board"><canvas id="c" width="720" height="360"></canvas></div>
<p class="hint"><button type="button" class="ghost" id="reset">重設本局</button></p>
${previewBoot(
  project.id,
  `
const title=document.getElementById('title');
const scoreEl=document.getElementById('score');
const bestEl=document.getElementById('best');
const shotsEl=document.getElementById('shots');
title.textContent=data.title||'小遊戲';
scoreEl.textContent=String(data.score||0);
bestEl.textContent=String(data.best||0);
shotsEl.textContent=String(data.shots||0);
const canvas=document.getElementById('c');
const ctx=canvas.getContext('2d');
const W=canvas.width,H=canvas.height;
let ball={x:W*0.2,y:H*0.78,vx:0,vy:0,r:14,flying:false};
let aim=null;
const hoop={x:W*0.78,y:H*0.28,r:28};
function draw(){
  ctx.clearRect(0,0,W,H);
  const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#1e293b');g.addColorStop(1,'#0f172a');
  ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#334155';ctx.fillRect(0,H-36,W,36);
  ctx.strokeStyle='#f97316';ctx.lineWidth=6;ctx.beginPath();ctx.arc(hoop.x,hoop.y,hoop.r,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle='#94a3b8';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(hoop.x+hoop.r,hoop.y-8);ctx.lineTo(hoop.x+hoop.r+18,hoop.y-40);ctx.stroke();
  if(aim){ctx.strokeStyle='#38bdf8';ctx.setLineDash([6,6]);ctx.beginPath();ctx.moveTo(ball.x,ball.y);ctx.lineTo(aim.x,aim.y);ctx.stroke();ctx.setLineDash([]);}
  ctx.fillStyle='#f97316';ctx.beginPath();ctx.arc(ball.x,ball.y,ball.r,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,.25)';ctx.beginPath();ctx.arc(ball.x-4,ball.y-4,4,0,Math.PI*2);ctx.fill();
}
function resetBall(){ball={x:W*0.2,y:H*0.78,vx:0,vy:0,r:14,flying:false};aim=null;}
function scored(){const dx=ball.x-hoop.x,dy=ball.y-hoop.y;return Math.hypot(dx,dy)<hoop.r-4 && ball.vy>0;}
async function tick(){
  if(ball.flying){
    ball.vy+=0.45;ball.x+=ball.vx;ball.y+=ball.vy;
    if(scored()){
      data.score=(data.score||0)+1;data.best=Math.max(data.best||0,data.score);data.shots=(data.shots||0)+1;
      scoreEl.textContent=String(data.score);bestEl.textContent=String(data.best);shotsEl.textContent=String(data.shots);
      await save(data);resetBall();
    } else if(ball.y>H-40||ball.x<0||ball.x>W){
      data.shots=(data.shots||0)+1;shotsEl.textContent=String(data.shots);await save(data);resetBall();
    }
  }
  draw();requestAnimationFrame(tick);
}
function pos(e){const r=canvas.getBoundingClientRect();const sx=canvas.width/r.width,sy=canvas.height/r.height;const src=e.touches?e.touches[0]:e;return{x:(src.clientX-r.left)*sx,y:(src.clientY-r.top)*sy};}
canvas.onpointerdown=(e)=>{if(ball.flying)return;canvas.setPointerCapture(e.pointerId);aim=pos(e);};
canvas.onpointermove=(e)=>{if(!aim||ball.flying)return;aim=pos(e);};
canvas.onpointerup=()=>{if(!aim||ball.flying)return;ball.vx=(aim.x-ball.x)*0.12;ball.vy=(aim.y-ball.y)*0.12;ball.flying=true;aim=null;};
document.getElementById('reset').onclick=async()=>{data.score=0;scoreEl.textContent='0';await save(data);resetBall();};
requestAnimationFrame(tick);
`
)}</body></html>`;
}

/** Generic product shell for ideas that are not the starter templates. */
function appPreviewHtml(project: Project) {
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(project.title)}</title>
<style>
${sharedPreviewCss()}
.hero-fallback{height:160px;background:linear-gradient(135deg,#e2e8f0,#f8fafc);display:grid;place-items:center;color:#64748b;font-size:13px}
.stat{font-size:28px;font-weight:700}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
</style></head><body>
<img class="hero" id="hero" alt=""/>
<div class="hero-fallback" id="heroFallback" hidden>Product preview</div>
<header><h1 id="title"></h1><p class="muted" id="blurb"></p></header>
<section class="card">
  <div class="muted">互動次數</div>
  <div class="stat" id="taps">0</div>
  <div class="actions">
    <button type="button" id="act">主要操作</button>
    <button type="button" id="noteBtn" style="background:#fff;color:#111;border:1px solid #e5e5e5">留下一筆備註</button>
  </div>
</section>
<section id="notes" style="padding:0 16px 16px"></section>
${previewBoot(
  project.id,
  `
document.getElementById('title').textContent=data.title||'App';
document.getElementById('blurb').textContent=data.blurb||'';
document.getElementById('taps').textContent=String(data.taps||0);
const hero=document.getElementById('hero');const fb=document.getElementById('heroFallback');
if(data.hero){hero.src=data.hero;hero.onerror=()=>{hero.style.display='none';fb.hidden=false;};}else{hero.style.display='none';fb.hidden=false;}
const notes=document.getElementById('notes');notes.innerHTML='';
(data.notes||[]).forEach(n=>{const el=document.createElement('div');el.className='card';el.textContent=n;notes.appendChild(el);});
document.getElementById('act').onclick=async()=>{data.taps=(data.taps||0)+1;await save(data);};
document.getElementById('noteBtn').onclick=async()=>{const t=prompt('備註');if(!t||!t.trim())return;data.notes=data.notes||[];data.notes.unshift(t.trim());await save(data);};
`
)}</body></html>`;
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

/** Block HTTP file browse/read of Relay agent meta (session ids, absolute paths). */
function assertGuestReadableWorkspacePath(rel: string) {
  const n = rel.replace(/\\/g, "/").replace(/^\/+/, "");
  if (n === ".relay" || n.startsWith(".relay/")) {
    throw Object.assign(new Error("Forbidden path"), { code: "forbidden" });
  }
}

export function listFiles(projectId: string, rel = "") {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  assertGuestReadableWorkspacePath(rel);
  const target = assertInsideWorkspace(project.workspace_path, path.join(project.workspace_path, rel));
  if (!fs.existsSync(target)) return [];
  const st = fs.statSync(target);
  if (st.isFile()) return [{ name: path.basename(target), path: rel, type: "file" }];
  return fs
    .readdirSync(target)
    .filter((name) => {
      // Hide .relay at workspace root even when listing ""
      if (!rel && name === ".relay") return false;
      return true;
    })
    .map((name) => {
      const p = path.join(target, name);
      return {
        name,
        path: path.join(rel, name).replace(/\\/g, "/"),
        type: fs.statSync(p).isDirectory() ? "dir" : "file",
      };
    });
}

const CODE_SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  ".vite",
  ".git",
  ".next",
  "dist",
  "build",
  ".relay",
  "coverage",
]);

const CODE_TEXT_EXT =
  /\.(html?|css|js|jsx|mjs|cjs|ts|tsx|json|md|txt|svg|map|yml|yaml|toml|env|sh|gitignore)$/i;

/** Full workspace text-file tree for the Code panel (not just frontend/src). */
export function listProjectCodeFiles(projectId: string): {
  name: string;
  path: string;
  type: "file";
}[] {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  const root = path.resolve(project.workspace_path);
  const out: { name: string; path: string; type: "file" }[] = [];

  const walk = (dir: string) => {
    let names: string[] = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (name === "." || name === "..") continue;
      if (CODE_SKIP_DIRS.has(name)) continue;
      const full = path.join(dir, name);
      let st: fs.Stats;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(full);
        continue;
      }
      if (!st.isFile()) continue;
      if (!CODE_TEXT_EXT.test(name) && name !== "AGENTS.md" && name !== "Dockerfile") continue;
      if (st.size > 1_500_000) continue;
      const rel = full.slice(root.length + 1).replace(/\\/g, "/");
      out.push({ name, path: rel, type: "file" });
    }
  };

  walk(root);
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
}

export function preferredCodeFile(projectId: string): string {
  const files = listProjectCodeFiles(projectId).map((f) => f.path);
  const prefer = [
    "frontend/src/App.tsx",
    "frontend/src/app.tsx",
    "backend/src/server.mjs",
    "frontend/src/main.tsx",
    "frontend/src/index.tsx",
    "frontend/package.json",
    "backend/package.json",
    "frontend/vite.config.ts",
    "frontend/index.html",
    "frontend/preview.html",
    "preview.html",
  ];
  for (const p of prefer) {
    if (files.includes(p)) return p;
  }
  // Prefer HTML prototype when React sources are not written yet
  if (files.includes("preview.html")) return "preview.html";
  const src = files.find((f) => f.startsWith("frontend/src/"));
  return src || files[0] || "frontend/src/App.tsx";
}

export function readFileSafe(projectId: string, rel: string) {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  assertGuestReadableWorkspacePath(rel);
  const target = assertInsideWorkspace(project.workspace_path, path.join(project.workspace_path, rel));
  return fs.readFileSync(target, "utf8");
}

export function writeFileSafe(projectId: string, rel: string, content: string) {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  const normalized = rel.replace(/\\/g, "/").replace(/^\/+/, "");
  assertGuestReadableWorkspacePath(normalized);
  const target = assertInsideWorkspace(project.workspace_path, path.join(project.workspace_path, normalized));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);

  // Keep root preview.html in sync when editing frontend/preview.html
  if (/^frontend\/preview\.html$/i.test(normalized)) {
    fs.copyFileSync(target, path.join(project.workspace_path, "preview.html"));
  }
  publish(projectId, "preview", { rev: Date.now() });
  return { ok: true, previewRev: Date.now() };
}

export function cancelRun(projectId: string) {
  const keepReady = hasSuccessfulPreview(projectId);
  const result = withDb((db) => {
    expireStaleClaimsOn(db);
    invalidateClaimOn(db, projectId, "cancel");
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
    discardSteerForRun(projectId, result.runId);
    abortProjectDrain(projectId);
    runAbortControllers.get(result.runId)?.abort();
    runAbortControllers.delete(result.runId);
    finalizeLiveImplementMessages(projectId, result.runId, { stage: "cancelled" });
    insertMessage(projectId, "system", "已取消執行。");
    publish(projectId, "run_status", { runId: result.runId, status: "cancelled" });
    // Do not endCursorTurn here — owning turn's finally finishes with its token (C-01)
  }
  return result;
}

/** Resume implement from existing workspace — skip Mike clarify restart. */
export function resumeImplement(
  projectId: string,
  opts?: { onImplementDone?: () => void; actorId?: string | null }
) {
  const project = getProject(projectId);
  if (!project?.idea) throw new Error("no_idea");
  const owner = (opts?.actorId || "").trim() || "anonymous";

  type ResumeClaim =
    | { kind: "busy" }
    | { kind: "ok"; runId: string; workItemId: string; fence: number; oldRunIds: string[] };

  const claimed: ResumeClaim = withDb((db) => {
    expireStaleClaimsOn(db);
    if (hasActiveImplementClaimOn(db, projectId)) {
      rejectBusyOn(db, projectId);
      return { kind: "busy" };
    }
    invalidateClaimOn(db, projectId, "resume");
    const oldRunIds: string[] = [];
    for (const r of db.runs) {
      if (
        r.project_id === projectId &&
        ["queued", "running", "awaiting_confirm"].includes(r.status)
      ) {
        oldRunIds.push(r.id);
        r.status = "cancelled";
        r.finished_at = now();
        r.error_summary = "superseded_by_resume";
      }
    }
    const id = ulid();
    db.runs.push({
      id,
      project_id: projectId,
      trigger: "manual_retry",
      status: "running",
      idempotency_key: `resume:${id}`,
      current_stage: "implement",
      created_at: now(),
    });
    const claim = claimImplementOn(db, projectId, id, owner);
    if (!claim.ok) return { kind: "busy" };
    const p = db.projects.find((x) => x.id === projectId);
    if (p) {
      p.status = "running";
      p.updated_at = now();
    }
    return {
      kind: "ok",
      runId: id,
      workItemId: claim.workItemId,
      fence: claim.fence,
      oldRunIds,
    };
  });

  if (claimed.kind !== "ok") {
    throw Object.assign(new Error("建置已在進行"), { code: "busy" });
  }

  const { runId, workItemId, fence, oldRunIds } = claimed;
  for (const oldId of oldRunIds) {
    runAbortControllers.get(oldId)?.abort();
    runAbortControllers.delete(oldId);
  }

  const resumeBody = hasWorkspaceProduct(project.workspace_path)
    ? "從現有程式碼接續建置（不會重頭對齊範圍）。"
    : "重新開始建置。";
  insertMessage(projectId, "alex", resumeBody, { type: "implement", stage: "resume" }, runId);
  publish(projectId, "run_status", { runId, status: "running", stage: "implement" });
  void implementWithCursor(projectId, runId, { workItemId, fence }).finally(() => {
    opts?.onImplementDone?.();
  });
  return { runId, resumed: true, awaitingConfirm: false };
}

export function retryFailed(
  projectId: string,
  opts?: { onImplementDone?: () => void; actorId?: string | null }
) {
  expireStaleClaims();
  const project = getProject(projectId);
  if (!project?.idea) throw new Error("no_idea");
  // Partial build already in workspace → continue implement; don't re-open Mike clarify.
  if (hasWorkspaceProduct(project.workspace_path)) {
    return resumeImplement(projectId, opts);
  }
  const result = startDecomposeRun(projectId, project.idea, "manual_retry", `retry:${ulid()}`);
  opts?.onImplementDone?.();
  return result;
}

export async function generateAssetForProject(projectId: string, prompt: string, filename = "gen.png") {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  const plan = buildMediaPlan(project.idea || prompt);
  const preferred =
    plan.slots.find((s) => s.mediaType === "image" && s.url)?.url ||
    plan.slots.find((s) => s.url)?.url;
  const ext = preferred && /\.mp4(\?|$)/i.test(preferred) ? ".mp4" : path.extname(filename) || ".jpg";
  const safeName = safeBasename(
    filename.replace(/\.[^.]+$/, ext),
    `asset-${Date.now()}${ext}`
  );
  const outPath = assertInsideWorkspace(
    project.workspace_path,
    path.join(project.workspace_path, "assets", safeName)
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const media = await materializeMediaPlan(project.workspace_path, project.idea || prompt);
  const hit =
    media.files.find((f) => f.filename === safeName) ||
    media.files.find((f) => f.mediaType === "image") ||
    media.files[0];
  if (!hit) throw new Error("media_materialize_failed");
  for (const f of media.files) {
    registerAsset(projectId, f.filename, f.mediaType, f.source, f.path, prompt, f.source === "code");
  }
  return listAssets(projectId).find((a) => a.filename === hit.filename);
}

export function latestRun(projectId: string) {
  return [...loadDb().runs]
    .filter((r) => r.project_id === projectId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
}
