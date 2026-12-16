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

/** Install + build Vite React app in workspace/frontend; also npm install backend when present. */
export async function buildFrontendApp(
  workspacePath: string,
  opts?: { timeoutMs?: number; onLog?: (line: string) => void }
): Promise<BuildResult> {
  const frontend = path.join(workspacePath, "frontend");
  const pkg = path.join(frontend, "package.json");
  if (!fs.existsSync(pkg)) {
    return { ok: false, message: "frontend/package.json missing", log: "" };
  }

  const timeoutMs = opts?.timeoutMs ?? 300_000;
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";

  const backendInstall = await installBackendApp(workspacePath, opts);

  opts?.onLog?.("frontend npm install…");
  const install = await run(npmCmd, ["install", "--no-fund", "--no-audit"], frontend, Math.min(timeoutMs, 180_000));
  if (install.code !== 0) {
    return { ok: false, message: "npm install failed", log: `${backendInstall.log}\n${install.log}` };
  }

  opts?.onLog?.("frontend npm run build…");
  const build = await run(npmCmd, ["run", "build"], frontend, timeoutMs);
  const distIndex = path.join(frontend, "dist", "index.html");
  if (build.code !== 0 || !fs.existsSync(distIndex)) {
    return {
      ok: false,
      message: "npm run build failed",
      log: `${backendInstall.log}\n${install.log}\n${build.log}`,
    };
  }
  if (!backendInstall.ok) {
    return {
      ok: false,
      message: backendInstall.message,
      log: `${backendInstall.log}\n${install.log}\n${build.log}`,
    };
  }
  return { ok: true, distIndex, log: `${backendInstall.log}\n${install.log}\n${build.log}` };
}

export function hasFrontendDist(workspacePath: string): boolean {
  return fs.existsSync(path.join(workspacePath, "frontend", "dist", "index.html"));
}

export function frontendDistRoot(workspacePath: string): string {
  return path.join(workspacePath, "frontend", "dist");
}
