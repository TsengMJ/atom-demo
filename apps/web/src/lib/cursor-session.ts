import fs from "node:fs";
import path from "node:path";
import { createCursorChat } from "@relay/cursor-runner";
import { config } from "./config";
import { loadDb, withDb, type Project } from "./store";

function now() {
  return new Date().toISOString();
}

function getProject(projectId: string): Project | undefined {
  return loadDb().projects.find((p) => p.id === projectId);
}

export function updateProjectCursorChat(projectId: string, chatId: string) {
  withDb((db) => {
    const p = db.projects.find((x) => x.id === projectId);
    if (!p) return;
    p.cursor_chat_id = chatId;
    p.updated_at = now();
  });
}

export function relayMetaDir(workspacePath: string) {
  return path.join(workspacePath, ".relay");
}

export function chatHistoryPath(workspacePath: string) {
  return path.join(relayMetaDir(workspacePath), "chat-history.md");
}

export function contextPath(workspacePath: string) {
  return path.join(relayMetaDir(workspacePath), "context.md");
}

/** Write Relay chat + workspace pointers for the Cursor agent to read. */
export function writeRelayAgentContext(projectId: string) {
  const project = getProject(projectId);
  if (!project) return;
  const dir = relayMetaDir(project.workspace_path);
  fs.mkdirSync(dir, { recursive: true });

  const msgs = loadDb()
    .chat_messages.filter((m) => m.project_id === projectId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const lines = [
    `# Relay chat history — project ${projectId}`,
    "",
    `Updated: ${now()}`,
    `Idea: ${project.idea || "(none)"}`,
    "",
    "---",
    "",
  ];
  for (const m of msgs.slice(-80)) {
    const role = m.role.toUpperCase();
    const body = (m.body || "").trim();
    if (!body) continue;
    lines.push(`## ${role} · ${m.created_at}`);
    lines.push(body.length > 4000 ? `${body.slice(0, 4000)}…` : body);
    lines.push("");
  }
  fs.writeFileSync(chatHistoryPath(project.workspace_path), lines.join("\n"), "utf8");

  const ctx = [
    `# Relay project context`,
    "",
    `- projectId: \`${projectId}\``,
    `- workspace (code root / cwd): \`${project.workspace_path}\``,
    `- cursorChatId: \`${project.cursor_chat_id || "(none yet)"}\``,
    `- status: \`${project.status}\``,
    "",
    `## How to recover prior conversation`,
    `1. Read \`.relay/chat-history.md\` in this workspace (Relay Mike/Alex/user turns).`,
    `2. If resuming a Cursor session, conversation memory may already be in-chat.`,
    `3. Inspect code under \`frontend/\`, \`backend/\`, \`assets/\`, \`scope.md\`.`,
    "",
    `## Continue rule`,
    `Base the next work on disk + chat history. Do not pretend this is a blank project.`,
    "",
  ].join("\n");
  fs.writeFileSync(contextPath(project.workspace_path), ctx, "utf8");
}

export function newSessionBootstrapPrompt(
  projectId: string,
  taskPrompt: string,
  previousChatId?: string | null
) {
  const project = getProject(projectId);
  const ws = project?.workspace_path || "(unknown)";
  return [
    `NEW CURSOR SESSION assigned to Relay project ${projectId}.`,
    `Previous Cursor chat id (unusable): ${previousChatId || "none"}.`,
    `1) Recover Relay dialogue: read \`.relay/chat-history.md\`.`,
    `2) Code lives here (cwd): \`${ws}\` — inspect frontend/, backend/, assets/, scope.md, .relay/context.md.`,
    `Continue from the current workspace state; do not restart from zero.`,
    "",
    "---",
    "",
    taskPrompt,
  ].join("\n");
}

export function isCursorSessionDeadError(message: string): boolean {
  const m = (message || "").toLowerCase();
  return /session not found|chat not found|unable to resume|invalid chat|unknown chat|no such (chat|session)|resume failed/.test(
    m
  );
}

/** Ensure project has a Cursor chat id (create via CLI when missing). */
export async function ensureProjectCursorChat(projectId: string): Promise<string> {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  if (project.cursor_chat_id?.trim()) return project.cursor_chat_id.trim();

  if (config.mockCursor) {
    const id = `mock-chat-${projectId.toLowerCase()}`;
    updateProjectCursorChat(projectId, id);
    return id;
  }

  const id = await createCursorChat();
  updateProjectCursorChat(projectId, id);
  return id;
}

/** Replace project Cursor chat (after resume failure). Returns new id. */
export async function rotateProjectCursorChat(
  projectId: string,
  opts?: { reason?: string }
): Promise<{ previousId: string | null; chatId: string }> {
  const project = getProject(projectId);
  if (!project) throw new Error("not_found");
  const previousId = project.cursor_chat_id || null;

  const meta = relayMetaDir(project.workspace_path);
  fs.mkdirSync(meta, { recursive: true });
  fs.appendFileSync(
    path.join(meta, "session-log.txt"),
    `${now()} rotate previous=${previousId || "-"} reason=${opts?.reason || "unspecified"}\n`,
    "utf8"
  );

  if (config.mockCursor) {
    const id = `mock-chat-${projectId.toLowerCase()}-${Date.now().toString(36)}`;
    updateProjectCursorChat(projectId, id);
    return { previousId, chatId: id };
  }

  const id = await createCursorChat();
  updateProjectCursorChat(projectId, id);
  return { previousId, chatId: id };
}
