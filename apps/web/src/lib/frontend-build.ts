import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export type BuildResult =
  | { ok: true; distIndex: string; log: string }
  | { ok: false; message: string; log: string };

function run(cmd: string, args: string[], cwd: string, timeoutMs: number): Promise<{ code: number; log: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      env: process.env,
      shell: process.platform === "win32",
    });
    let log = "";
    const append = (buf: Buffer) => {
      log += buf.toString();
      if (log.length > 80_000) log = log.slice(-80_000);
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      resolve({ code: 124, log: log + "\n[timeout]" });
    }, timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, log });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: 1, log: log + `\n${err.message}` });
    });
  });
}

/** Install backend deps when backend/package.json exists (does not start the server). */
export async function installBackendApp(
  workspacePath: string,
  opts?: { timeoutMs?: number; onLog?: (line: string) => void }
): Promise<BuildResult> {
  const backend = path.join(workspacePath, "backend");
  const pkg = path.join(backend, "package.json");
  if (!fs.existsSync(pkg)) {
    return { ok: true, distIndex: "", log: "no backend/package.json — skip" };
  }
  const timeoutMs = opts?.timeoutMs ?? 180_000;
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  opts?.onLog?.("backend npm install…");
  const install = await run(npmCmd, ["install", "--no-fund", "--no-audit"], backend, timeoutMs);
  if (install.code !== 0) {
    return { ok: false, message: "backend npm install failed", log: install.log };
  }
  return { ok: true, distIndex: "", log: install.log };
}

export type BuildFrontendOpts = {
  timeoutMs?: number;
  onLog?: (line: string) => void;
  /** Skip npm install when node_modules already present (faster live rebuilds). */
  skipInstall?: boolean;
  /** Skip backend install — use during mid-run live preview. */
  skipBackend?: boolean;
};

/** True when frontend looks buildable enough to attempt Vite build. */
export function hasFrontendProject(workspacePath: string): boolean {
  const frontend = path.join(workspacePath, "frontend");
  return (
    fs.existsSync(path.join(frontend, "package.json")) &&
    (fs.existsSync(path.join(frontend, "index.html")) ||
      fs.existsSync(path.join(frontend, "src", "main.tsx")) ||
      fs.existsSync(path.join(frontend, "src", "App.tsx")) ||
      fs.existsSync(path.join(frontend, "src", "app.tsx")))
  );
}

/** Install + build Vite React app in workspace/frontend; also npm install backend when present. */
export async function buildFrontendApp(
  workspacePath: string,
  opts?: BuildFrontendOpts
): Promise<BuildResult> {
  const frontend = path.join(workspacePath, "frontend");
  const pkg = path.join(frontend, "package.json");
  if (!fs.existsSync(pkg)) {
    return { ok: false, message: "frontend/package.json missing", log: "" };
  }

  const timeoutMs = opts?.timeoutMs ?? 300_000;
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";

  const backendInstall = opts?.skipBackend
    ? ({ ok: true as const, distIndex: "", log: "backend skipped" } satisfies BuildResult)
    : await installBackendApp(workspacePath, opts);

  const nodeModules = path.join(frontend, "node_modules");
  const canSkipInstall = Boolean(opts?.skipInstall && fs.existsSync(nodeModules));
  let installLog = "";
  if (!canSkipInstall) {
    opts?.onLog?.("frontend npm install…");
    const install = await run(npmCmd, ["install", "--no-fund", "--no-audit"], frontend, Math.min(timeoutMs, 180_000));
    installLog = install.log;
    if (install.code !== 0) {
      return { ok: false, message: "npm install failed", log: `${backendInstall.log}\n${install.log}` };
    }
  } else {
    opts?.onLog?.("frontend deps present — skip install");
  }

  opts?.onLog?.("frontend npm run build…");
  const build = await run(npmCmd, ["run", "build"], frontend, timeoutMs);
  const distIndex = path.join(frontend, "dist", "index.html");
  if (build.code !== 0 || !fs.existsSync(distIndex)) {
    return {
      ok: false,
      message: "npm run build failed",
      log: `${backendInstall.log}\n${installLog}\n${build.log}`,
    };
  }
  if (!backendInstall.ok) {
    return {
      ok: false,
      message: backendInstall.message,
      log: `${backendInstall.log}\n${installLog}\n${build.log}`,
    };
  }
  return { ok: true, distIndex, log: `${backendInstall.log}\n${installLog}\n${build.log}` };
}

export function hasFrontendDist(workspacePath: string): boolean {
  return fs.existsSync(path.join(workspacePath, "frontend", "dist", "index.html"));
}

export function frontendDistRoot(workspacePath: string): string {
  return path.join(workspacePath, "frontend", "dist");
}

/** True when workspace already has a real product scaffold (not empty dirs). */
export function hasWorkspaceProduct(workspacePath: string): boolean {
  const pkg = path.join(workspacePath, "frontend", "package.json");
  const srcRoot = path.join(workspacePath, "frontend", "src");
  if (!fs.existsSync(pkg) || !fs.existsSync(srcRoot)) return false;
  let count = 0;
  const walk = (dir: string) => {
    if (count >= 2) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (count >= 2) return;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ent.name === "node_modules" || ent.name === "dist") continue;
        walk(full);
      } else if (/\.(tsx|jsx|ts|js)$/i.test(ent.name)) {
        count += 1;
      }
    }
  };
  walk(srcRoot);
  return count >= 2;
}
