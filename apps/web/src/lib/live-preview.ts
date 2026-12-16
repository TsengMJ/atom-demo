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

function shouldIgnoreWatchPath(name: string): boolean {
  const n = name.replace(/\\/g, "/");
  // macOS often fires with null/empty — never treat as a source edit
  if (!n) return true;
  if (n.includes("node_modules") || n.startsWith("node_modules/")) return true;
  if (n.includes("/dist/") || n.startsWith("dist/") || n === "dist") return true;
  if (n.includes(".vite") || n.includes(".turbo")) return true;
  // Seeded stock media lands here; rebuilding for every copy causes reload storms
  if (n.includes("public/assets") || n.startsWith("public/assets")) return true;
  return false;
}

/** Fingerprint source files so fallback polling only rebuilds on real edits. */
function sourceFingerprint(frontendDir: string): string {
  const roots = [
    path.join(frontendDir, "src"),
    path.join(frontendDir, "index.html"),
    path.join(frontendDir, "package.json"),
    path.join(frontendDir, "vite.config.ts"),
    path.join(frontendDir, "vite.config.js"),
  ];
  const parts: string[] = [];
  const walk = (p: string, depth: number) => {
    if (depth > 8 || !fs.existsSync(p)) return;
    let st: fs.Stats;
    try {
      st = fs.statSync(p);
    } catch {
      return;
    }
    if (st.isFile()) {
      parts.push(`${p}:${st.mtimeMs}:${st.size}`);
      return;
    }
    if (!st.isDirectory()) return;
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(p);
    } catch {
      return;
    }
    for (const name of entries) {
      if (name === "node_modules" || name === "dist" || name.startsWith(".")) continue;
      walk(path.join(p, name), depth + 1);
    }
  };
  for (const r of roots) walk(r, 0);
  parts.sort();
  return parts.join("|");
}

function distFingerprint(workspacePath: string): string {
  const index = path.join(workspacePath, "frontend", "dist", "index.html");
  try {
    const st = fs.statSync(index);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return "";
  }
}

/**
 * During implement: watch frontend source and rebuild → publish preview.
 * Never blind-rebuild on empty watch events or a fixed timer.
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
  const frontendDir = path.join(opts.workspacePath, "frontend");
  let lastFingerprint = "";
  let lastDistFp = distFingerprint(opts.workspacePath);
  let lastNotifyAt = 0;

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const notify = (ok: boolean, reason: string, force = false) => {
    const now = Date.now();
    // Coalesce iframe reloads — UI remounts/reloads on every preview event
    if (!force && now - lastNotifyAt < 4000) return;
    lastNotifyAt = now;
    publish(opts.projectId, "preview", {
      rev: now,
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

    const beforeFp = sourceFingerprint(frontendDir);
    if (beforeFp && beforeFp === lastFingerprint && lastDistOk) {
      return;
    }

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
      lastFingerprint = sourceFingerprint(frontendDir);
      const nextDistFp = distFingerprint(opts.workspacePath);
      if (result.ok) {
        installed = true;
        lastDistOk = true;
        opts.onLog?.(`live preview #${builds} 就緒`);
        if (nextDistFp && nextDistFp !== lastDistFp) {
          lastDistFp = nextDistFp;
          notify(true, "built");
        }
      } else {
        opts.onLog?.(`live preview build 失敗：${result.message}`);
      }
    } catch (e) {
      builds += 1;
      const msg = e instanceof Error ? e.message : String(e);
      opts.onLog?.(`live preview 例外：${msg}`);
    } finally {
      building = false;
      if (pending && !stopped && !opts.signal.aborted) {
        pending = false;
        const fp = sourceFingerprint(frontendDir);
        if (fp && fp !== lastFingerprint) schedule();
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

  try {
    fs.mkdirSync(frontendDir, { recursive: true });
  } catch {
    /* ignore */
  }

  let watcher: fs.FSWatcher | null = null;
  const onFsEvent = (_event: string, filename: string | null) => {
    if (stopped || opts.signal.aborted) return;
    const name = filename || "";
    if (shouldIgnoreWatchPath(name)) return;
    schedule();
  };

  try {
    watcher = fs.watch(frontendDir, { recursive: true }, onFsEvent);
  } catch {
    watcher = null;
  }

  const poll = setInterval(() => {
    if (stopped || opts.signal.aborted) return;
    if (!hasFrontendProject(opts.workspacePath)) return;
    const fp = sourceFingerprint(frontendDir);
    if (!fp || fp === lastFingerprint) return;
    schedule();
  }, 5000);

  const onAbort = () => stop();
  opts.signal.addEventListener("abort", onAbort);

  if (hasFrontendProject(opts.workspacePath)) {
    lastFingerprint = "";
    schedule();
  }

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
    requestBuild: () => {
      lastFingerprint = "";
      schedule();
    },
    stop,
  };
}
