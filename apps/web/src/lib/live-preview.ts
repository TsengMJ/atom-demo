import fs from "node:fs";
import path from "node:path";
import { buildFrontendApp, hasFrontendDist, hasFrontendProject } from "./frontend-build";
import { publish } from "./sse";

export type LivePreviewHandle = {
  /** Queue a rebuild now (debounced). */
  requestBuild: () => void;
  stop: () => void;
};

type StartOpts = {
  projectId: string;
  workspacePath: string;
  signal: AbortSignal;
  /** Debounce window for filesystem bursts. */
  debounceMs?: number;
  onLog?: (line: string) => void;
};

/**
 * During implement: watch frontend/ and rebuild → publish preview so the iframe hard-reloads.
 * Intermediate broken builds are OK — we still notify so the user sees change / errors.
 */
export function startLivePreviewBuilder(opts: StartOpts): LivePreviewHandle {
  const debounceMs = opts.debounceMs ?? 1800;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let building = false;
  let pending = false;
  let stopped = false;
  let installed = fs.existsSync(path.join(opts.workspacePath, "frontend", "node_modules"));
  let lastDistOk = hasFrontendDist(opts.workspacePath);
  let builds = 0;

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const notify = (ok: boolean, reason: string) => {
    publish(opts.projectId, "preview", {
      rev: Date.now(),
      live: true,
      ok,
      reason,
      builds,
      hasDist: hasFrontendDist(opts.workspacePath),
    });
  };

  const buildOnce = async () => {
    if (stopped || opts.signal.aborted) return;
    if (building) {
      pending = true;
      return;
    }
    if (!hasFrontendProject(opts.workspacePath)) return;

    building = true;
    try {
      opts.onLog?.("live preview：偵測到前端變更，開始建置…");
      const result = await buildFrontendApp(opts.workspacePath, {
        skipInstall: installed,
        skipBackend: true,
        timeoutMs: 180_000,
        onLog: opts.onLog,
      });
      builds += 1;
      if (result.ok) {
        installed = true;
        lastDistOk = true;
        opts.onLog?.(`live preview #${builds} 就緒`);
        notify(true, "built");
      } else {
        opts.onLog?.(`live preview build 失敗：${result.message}`);
        // Still hard-reload: last good dist may remain, or iframe shows error — both OK for UX
        notify(lastDistOk, result.message);
      }
    } catch (e) {
      builds += 1;
      const msg = e instanceof Error ? e.message : String(e);
      opts.onLog?.(`live preview 例外：${msg}`);
      notify(lastDistOk, msg);
    } finally {
      building = false;
      if (pending && !stopped && !opts.signal.aborted) {
        pending = false;
        schedule();
      }
    }
  };

  const schedule = () => {
    if (stopped || opts.signal.aborted) return;
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      void buildOnce();
    }, debounceMs);
  };

  const frontendDir = path.join(opts.workspacePath, "frontend");
  try {
    fs.mkdirSync(frontendDir, { recursive: true });
  } catch {
    /* ignore */
  }

  let watcher: fs.FSWatcher | null = null;
  const onFsEvent = (_event: string, filename: string | null) => {
    if (stopped || opts.signal.aborted) return;
    const name = filename || "";
    if (!name) {
      schedule();
      return;
    }
    if (name.includes("node_modules") || name.includes(`${path.sep}dist${path.sep}`) || name.startsWith("dist")) {
      return;
    }
    schedule();
  };

  try {
    watcher = fs.watch(frontendDir, { recursive: true }, onFsEvent);
  } catch {
    // Some platforms reject recursive watch — fall back to polling mtime below
    watcher = null;
  }

  const poll = setInterval(() => {
    if (stopped || opts.signal.aborted) return;
    if (hasFrontendProject(opts.workspacePath)) schedule();
  }, 3500);

  const onAbort = () => stop();
  opts.signal.addEventListener("abort", onAbort);

  // If scaffold already exists when implement starts, kick ASAP
  if (hasFrontendProject(opts.workspacePath)) schedule();

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimer();
    clearInterval(poll);
    opts.signal.removeEventListener("abort", onAbort);
    try {
      watcher?.close();
    } catch {
      /* ignore */
    }
    watcher = null;
  }

  return {
    requestBuild: schedule,
    stop,
  };
}
