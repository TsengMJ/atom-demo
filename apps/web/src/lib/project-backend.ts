import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { loadDb, withDb, type Project } from "./store";

const PORT_BASE = Number(process.env.RELAY_BACKEND_PORT_BASE || 18800);
const PORT_SPAN = Number(process.env.RELAY_BACKEND_PORT_SPAN || 200);

type LiveBackend = {
  projectId: string;
  port: number;
  child: ChildProcess;
  pid: number;
  sourceSig: string;
};

const live = new Map<string, LiveBackend>();

function now() {
  return new Date().toISOString();
}

function relayDir(workspacePath: string) {
  return path.join(workspacePath, ".relay");
}

function pidPath(workspacePath: string) {
  return path.join(relayDir(workspacePath), "backend.pid");
}

function portEnvPath(workspacePath: string) {
  return path.join(relayDir(workspacePath), "backend.env");
}

function sourceSigPath(workspacePath: string) {
  return path.join(relayDir(workspacePath), "backend.source-sig");
}

function preferPort(projectId: string): number {
  let h = 0;
  for (let i = 0; i < projectId.length; i++) h = (h * 31 + projectId.charCodeAt(i)) >>> 0;
  return PORT_BASE + (h % PORT_SPAN);
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => {
      server.close(() => resolve(true));
    });
    server.listen(port, "127.0.0.1");
  });
}

async function findFreePort(preferred: number): Promise<number> {
  for (let i = 0; i < PORT_SPAN; i++) {
    const port = PORT_BASE + ((preferred - PORT_BASE + i) % PORT_SPAN);
    if (await isPortFree(port)) return port;
  }
  throw new Error("no_free_backend_port");
}

function getProjectRow(projectId: string): Project | undefined {
  return loadDb().projects.find((p) => p.id === projectId);
}

function setProjectPort(projectId: string, port: number) {
  withDb((db) => {
    const i = db.projects.findIndex((p) => p.id === projectId);
    if (i < 0) return;
    db.projects[i] = { ...db.projects[i], backend_port: port, updated_at: now() };
  });
}

export function getProjectBackendPort(projectId: string): number | undefined {
  return getProjectRow(projectId)?.backend_port ?? undefined;
}

export async function allocateBackendPort(projectId: string): Promise<number> {
  const existing = getProjectBackendPort(projectId);
  if (existing && existing >= PORT_BASE && existing < PORT_BASE + PORT_SPAN) {
    return existing;
  }
  const preferred = preferPort(projectId);
  const port = await findFreePort(preferred);
  setProjectPort(projectId, port);
  const project = getProjectRow(projectId);
  if (project) {
    fs.mkdirSync(relayDir(project.workspace_path), { recursive: true });
    fs.writeFileSync(portEnvPath(project.workspace_path), `PORT=${port}\n`, "utf8");
  }
  return port;
}

async function healthOk(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: AbortSignal.timeout(1500),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function readPidFile(workspacePath: string): number | null {
  try {
    const raw = fs.readFileSync(pidPath(workspacePath), "utf8").trim();
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readStoredSourceSig(workspacePath: string): string {
  try {
    return fs.readFileSync(sourceSigPath(workspacePath), "utf8").trim();
  } catch {
    return "";
  }
}

function writeStoredSourceSig(workspacePath: string, sig: string) {
  fs.mkdirSync(relayDir(workspacePath), { recursive: true });
  fs.writeFileSync(sourceSigPath(workspacePath), sig, "utf8");
}

/**
 * Fingerprint backend sources so we restart when Cursor updates routes
 * while an old Express process is still healthy on /health.
 */
export function backendSourceFingerprint(workspacePath: string): string {
  const backendDir = path.join(workspacePath, "backend");
  const parts: string[] = [];
  const consider = (p: string) => {
    try {
      const st = fs.statSync(p);
      if (st.isFile()) parts.push(`${p}:${st.mtimeMs}:${st.size}`);
    } catch {
      /* ignore */
    }
  };
  consider(path.join(backendDir, "package.json"));
  const srcDir = path.join(backendDir, "src");
  const walk = (dir: string, depth: number) => {
    if (depth > 6 || !fs.existsSync(dir)) return;
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const full = path.join(dir, name);
      let st: fs.Stats;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(full, depth + 1);
        continue;
      }
      if (!/\.(mjs|cjs|js|ts|json)$/i.test(name)) continue;
      parts.push(`${full}:${st.mtimeMs}:${st.size}`);
    }
  };
  walk(srcDir, 0);
  parts.sort();
  return parts.join("|");
}

/** True when a running backend was started from older sources (or never recorded). */
export function isBackendSourceStale(workspacePath: string): boolean {
  const current = backendSourceFingerprint(workspacePath);
  if (!current) return false;
  const stored = readStoredSourceSig(workspacePath);
  return stored !== current;
}

async function npmInstallBackend(backendDir: string): Promise<void> {
  if (fs.existsSync(path.join(backendDir, "node_modules", "express"))) return;
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  await new Promise<void>((resolve, reject) => {
    const child = spawn(npmCmd, ["install", "--no-fund", "--no-audit"], {
      cwd: backendDir,
      env: process.env,
      stdio: "ignore",
    });
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      reject(new Error("backend_npm_install_timeout"));
    }, 120_000);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`backend_npm_install_failed:${code}`));
    });
  });
}

function spawnBackend(projectId: string, workspacePath: string, port: number, sourceSig: string): LiveBackend {
  const backendDir = path.join(workspacePath, "backend");
  const entry = path.join(backendDir, "src", "server.mjs");
  if (!fs.existsSync(entry)) {
    throw new Error("backend_entry_missing");
  }
  const child = spawn(process.execPath, [entry], {
    cwd: backendDir,
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore",
    detached: false,
  });
  if (!child.pid) throw new Error("backend_spawn_failed");
  fs.mkdirSync(relayDir(workspacePath), { recursive: true });
  fs.writeFileSync(pidPath(workspacePath), String(child.pid), "utf8");
  fs.writeFileSync(portEnvPath(workspacePath), `PORT=${port}\n`, "utf8");
  writeStoredSourceSig(workspacePath, sourceSig);
  const rec: LiveBackend = { projectId, port, child, pid: child.pid, sourceSig };
  live.set(projectId, rec);
  child.on("exit", () => {
    const cur = live.get(projectId);
    if (cur?.pid === child.pid) live.delete(projectId);
  });
  return rec;
}

async function waitPortFree(port: number, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isPortFree(port)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
}

export type EnsureBackendOpts = {
  /** Kill and respawn even when health + source sig look fine. */
  forceRestart?: boolean;
};

/** Ensure this project's Express is listening on its allocated port (fresh sources). */
export async function ensureProjectBackend(
  projectId: string,
  opts?: EnsureBackendOpts
): Promise<number> {
  const project = getProjectRow(projectId);
  if (!project) throw new Error("not_found");
  const backendPkg = path.join(project.workspace_path, "backend", "package.json");
  if (!fs.existsSync(backendPkg)) {
    throw new Error("backend_missing");
  }

  const port = await allocateBackendPort(projectId);
  const sourceSig = backendSourceFingerprint(project.workspace_path);
  const stale = opts?.forceRestart || isBackendSourceStale(project.workspace_path);
  const healthy = await healthOk(port);

  if (healthy && !stale) {
    return port;
  }

  // Health OK but sources changed (or force): stop before respawn.
  // Or health down: clear stale pid and start.
  stopProjectBackend(projectId);
  await waitPortFree(port);

  // If something else still holds the port, last-resort SIGKILL
  if (!(await isPortFree(port))) {
    const leftover = readPidFile(project.workspace_path);
    if (leftover && processAlive(leftover)) {
      try {
        process.kill(leftover, "SIGKILL");
      } catch {
        /* ignore */
      }
      await waitPortFree(port, 2000);
    }
  }

  await npmInstallBackend(path.join(project.workspace_path, "backend"));
  spawnBackend(projectId, project.workspace_path, port, sourceSig || `spawn:${Date.now()}`);

  for (let i = 0; i < 40; i++) {
    if (await healthOk(port)) return port;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`backend_health_timeout:${port}`);
}

export function stopProjectBackend(projectId: string) {
  const project = getProjectRow(projectId);
  const cached = live.get(projectId);
  if (cached) {
    try {
      cached.child.kill("SIGTERM");
    } catch {
      /* ignore */
    }
    live.delete(projectId);
  }
  if (project) {
    const pid = readPidFile(project.workspace_path);
    if (pid && processAlive(pid)) {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        /* ignore */
      }
    }
    try {
      fs.rmSync(pidPath(project.workspace_path), { force: true });
    } catch {
      /* ignore */
    }
  }
}
