import path from "node:path";

/** Ensure resolved target stays inside workspace root. */
export function assertInsideWorkspace(workspaceRoot: string, targetPath: string): string {
  const base = path.resolve(workspaceRoot);
  const target = path.resolve(targetPath);
  const sep = path.sep;
  if (target !== base && !target.startsWith(base + sep)) {
    throw Object.assign(new Error("path_escape"), { code: "path_escape" });
  }
  return target;
}

/** Safe basename only — strips directories / traversal. */
export function safeBasename(filename: string, fallback = "asset.png"): string {
  const base = path.basename(filename.replace(/\\/g, "/")).trim();
  if (!base || base === "." || base === "..") return fallback;
  return base;
}
