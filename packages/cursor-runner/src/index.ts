import { spawn } from "node:child_process";
import fs from "node:fs";

export type ErrorClass = "network" | "timeout" | "heartbeat" | "crash" | "unknown";

export type RunnerEvent =
  | { type: "attempt_started"; attemptNo: number }
  | { type: "heartbeat"; at: string; source: "stdout" | "stream" | "fs" }
  | { type: "log"; line: string }
  | { type: "session"; chatId: string }
  | { type: "attempt_succeeded"; attemptNo: number }
  | { type: "attempt_failed"; attemptNo: number; errorClass: ErrorClass; retryable: boolean; message: string };

export type StartAttemptInput = {
  runId: string;
  projectId: string;
  workspacePath: string;
  prompt: string;
  attemptNo: number;
  heartbeatTimeoutMs: number;
  hardTimeoutMs: number;
  /** Cursor Agent chat/session id — passed as `--resume <id>` */
  chatId?: string | null;
};

export type RunWithRetryOptions = {
  maxAttempts?: number;
  backoffMs?: number[];
  heartbeatTimeoutMs?: number;
  hardTimeoutMs?: number;
  /** Abort the whole run (cancel) — kills current attempt and stops retries */
  signal?: AbortSignal;
  /** Injected for tests / mock mode */
  executeAttempt?: (
    input: StartAttemptInput,
    onEvent: (e: RunnerEvent) => void,
    signal: AbortSignal
  ) => Promise<{ ok: true } | { ok: false; errorClass: ErrorClass; message: string; retryable: boolean }>;
};

export type RunWithRetryResult =
  | { ok: true; attempts: number }
  | { ok: false; attempts: number; errorClass: ErrorClass; message: string };

const DEFAULT_BACKOFF = [2000, 5000, 15000];

function classifyMessage(msg: string): { errorClass: ErrorClass; retryable: boolean } {
  const m = msg.toLowerCase();
  if (/network|econnreset|etimedout|fetch failed|socket|enotfound|offline/.test(m)) {
    return { errorClass: "network", retryable: true };
  }
  if (/timeout|timed out/.test(m)) return { errorClass: "timeout", retryable: true };
  if (/heartbeat|hung|no progress/.test(m)) return { errorClass: "heartbeat", retryable: true };
  if (/quota|unauthorized|forbidden|api key/.test(m)) {
    return { errorClass: "unknown", retryable: false };
  }
  if (/session not found|chat not found|unable to resume|invalid chat|unknown chat|resume failed/.test(m)) {
    return { errorClass: "crash", retryable: true };
  }
  return { errorClass: "crash", retryable: true };
}

/** Create an empty Cursor chat and return its id. */
export async function createCursorChat(): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("agent", ["create-chat"], {
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    child.stdout?.on("data", (b: Buffer) => {
      out += b.toString();
    });
    child.stderr?.on("data", (b: Buffer) => {
      err += b.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      const id = out.trim().split(/\s+/)[0] || "";
      if (code === 0 && /^[0-9a-f-]{16,}$/i.test(id)) {
        resolve(id);
        return;
      }
      reject(new Error(`agent create-chat failed (code ${code}): ${(err || out).slice(0, 300)}`));
    });
  });
}

export function extractSessionIdFromLine(line: string): string | null {
  try {
    const j = JSON.parse(line) as { session_id?: string };
    if (typeof j.session_id === "string" && j.session_id.trim()) return j.session_id.trim();
  } catch {
    /* not json */
  }
  return null;
}

/** Real CLI attempt — spawn `agent -p --force` with heartbeat watchdog */
export async function executeCursorCliAttempt(
  input: StartAttemptInput,
  onEvent: (e: RunnerEvent) => void,
  signal: AbortSignal
): Promise<{ ok: true } | { ok: false; errorClass: ErrorClass; message: string; retryable: boolean }> {
  return new Promise((resolve) => {
    let settled = false;
    let lastBeat = Date.now();
    // Inherit host env so a logged-in `agent` CLI session works without CURSOR_API_KEY.
    const childEnv: NodeJS.ProcessEnv = { ...process.env };

    const redact = (line: string) =>
      line
        .replace(/(Bearer\s+)[A-Za-z0-9._\-]+/gi, "$1***")
        .replace(/((?:CURSOR_API_KEY|HF_TOKEN|API[_-]?KEY|TOKEN|SECRET)\s*[=:]\s*)\S+/gi, "$1***")
        .replace(/\/Users\/[^\s/]+/g, "/Users/***");

    const args = ["-p", "--force", "--trust", "--output-format", "stream-json"];
    if (input.chatId?.trim()) {
      args.push("--resume", input.chatId.trim());
    }
    args.push(input.prompt);

    const child = spawn("agent", args, {
      cwd: input.workspacePath,
      env: childEnv,
      stdio: ["ignore", "pipe", "pipe"] as const,
    });

    const finish = (
      result: { ok: true } | { ok: false; errorClass: ErrorClass; message: string; retryable: boolean }
    ) => {
      if (settled) return;
      settled = true;
      clearInterval(watch);
      clearTimeout(hard);
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      resolve(result);
    };

    const beat = (source: "stdout" | "stream" | "fs") => {
      lastBeat = Date.now();
      onEvent({ type: "heartbeat", at: new Date().toISOString(), source });
    };

    let stdoutBuf = "";
    let sawSession = false;
    const emitChunk = (chunk: string) => {
      const redacted = redact(chunk);
      beat("stdout");
      // Prefer line-oriented emit so stream-json rows become real steps upstream
      stdoutBuf += redacted;
      const parts = stdoutBuf.split(/\r?\n/);
      stdoutBuf = parts.pop() || "";
      for (const line of parts) {
        const t = line.trim();
        if (!t) continue;
        if (!sawSession) {
          const sid = extractSessionIdFromLine(t);
          if (sid) {
            sawSession = true;
            onEvent({ type: "session", chatId: sid });
          }
        }
        onEvent({ type: "log", line: t.slice(0, 800) });
      }
    };
    child.stdout?.on("data", (buf: Buffer) => emitChunk(buf.toString()));
    child.stderr?.on("data", (buf: Buffer) => emitChunk(buf.toString()));

    const watch = setInterval(() => {
      if (signal.aborted) {
        finish({ ok: false, errorClass: "unknown", message: "cancelled", retryable: false });
        return;
      }
      try {
        const st = fs.statSync(input.workspacePath);
        if (st.mtimeMs > lastBeat - 1000) beat("fs");
      } catch {
        /* ignore */
      }
      if (Date.now() - lastBeat > input.heartbeatTimeoutMs) {
        finish({
          ok: false,
          errorClass: "heartbeat",
          message: "No progress heartbeat — killing hung Cursor process",
          retryable: true,
        });
      }
    }, 2000);

    const hard = setTimeout(() => {
      finish({
        ok: false,
        errorClass: "timeout",
        message: "Hard timeout exceeded",
        retryable: true,
      });
    }, input.hardTimeoutMs);

    child.on("error", (err) => {
      const c = classifyMessage(err.message);
      finish({ ok: false, ...c, message: err.message });
    });

    child.on("close", (code) => {
      if (settled) return;
      const tail = stdoutBuf.trim();
      if (tail) {
        if (!sawSession) {
          const sid = extractSessionIdFromLine(tail);
          if (sid) onEvent({ type: "session", chatId: sid });
        }
        onEvent({ type: "log", line: redact(tail).slice(0, 800) });
      }
      stdoutBuf = "";
      if (code === 0) finish({ ok: true });
      else {
        const msg = `agent exited with code ${code}`;
        const c = classifyMessage(msg);
        finish({ ok: false, ...c, message: msg });
      }
    });

    signal.addEventListener("abort", () => {
      finish({ ok: false, errorClass: "unknown", message: "cancelled", retryable: false });
    });
  });
}

export async function runWithRetry(
  base: Omit<StartAttemptInput, "attemptNo">,
  onEvent: (e: RunnerEvent) => void,
  options: RunWithRetryOptions = {}
): Promise<RunWithRetryResult> {
  const maxAttempts = options.maxAttempts ?? 3;
  const backoff = options.backoffMs ?? DEFAULT_BACKOFF;
  const execute = options.executeAttempt ?? executeCursorCliAttempt;
  let lastError: { errorClass: ErrorClass; message: string } = {
    errorClass: "unknown",
    message: "no attempts",
  };

  const external = options.signal;

  for (let attemptNo = 1; attemptNo <= maxAttempts; attemptNo++) {
    if (external?.aborted) {
      return { ok: false, attempts: Math.max(0, attemptNo - 1), errorClass: "unknown", message: "cancelled" };
    }
    const ac = new AbortController();
    const onAbort = () => ac.abort();
    external?.addEventListener("abort", onAbort);
    if (external?.aborted) ac.abort();

    onEvent({ type: "attempt_started", attemptNo });
    const input: StartAttemptInput = {
      ...base,
      attemptNo,
      heartbeatTimeoutMs: options.heartbeatTimeoutMs ?? base.heartbeatTimeoutMs,
      hardTimeoutMs: options.hardTimeoutMs ?? base.hardTimeoutMs,
    };
    let result: { ok: true } | { ok: false; errorClass: ErrorClass; message: string; retryable: boolean };
    try {
      result = await execute(input, onEvent, ac.signal);
    } finally {
      external?.removeEventListener("abort", onAbort);
    }
    if (result.ok) {
      onEvent({ type: "attempt_succeeded", attemptNo });
      return { ok: true, attempts: attemptNo };
    }
    lastError = { errorClass: result.errorClass, message: result.message };
    onEvent({
      type: "attempt_failed",
      attemptNo,
      errorClass: result.errorClass,
      retryable: result.retryable,
      message: result.message,
    });
    if (external?.aborted || result.message === "cancelled") {
      return { ok: false, attempts: attemptNo, errorClass: "unknown", message: "cancelled" };
    }
    if (!result.retryable || attemptNo >= maxAttempts) {
      return { ok: false, attempts: attemptNo, ...lastError };
    }
    const wait = backoff[Math.min(attemptNo - 1, backoff.length - 1)] ?? 5000;
    const abortedDuringWait = await abortableSleep(wait, external);
    if (abortedDuringWait) {
      return { ok: false, attempts: attemptNo, errorClass: "unknown", message: "cancelled" };
    }
  }
  return { ok: false, attempts: maxAttempts, ...lastError };
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(true);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(false);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(true);
    };
    signal?.addEventListener("abort", onAbort);
  });
}
