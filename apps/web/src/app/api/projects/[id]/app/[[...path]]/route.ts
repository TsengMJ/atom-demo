import fs from "node:fs";
import path from "node:path";
import { assertProjectAccess, accessDenied } from "@/lib/access";
import { frontendDistRoot, hasFrontendDist } from "@/lib/frontend-build";
import { assertInsideWorkspace } from "@/lib/paths";

export const runtime = "nodejs";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json",
};

export async function GET(req: Request, ctx: { params: Promise<{ id: string; path?: string[] }> }) {
  const { id, path: parts } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  if (!hasFrontendDist(access.project.workspace_path)) {
    return new Response("App build not ready", { status: 404 });
  }

  const dist = frontendDistRoot(access.project.workspace_path);
  const rel = (parts || []).join("/") || "index.html";
  let target: string;
  try {
    target = assertInsideWorkspace(dist, path.join(dist, rel));
  } catch {
    return new Response("Forbidden", { status: 403 });
  }

  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    // SPA fallback
    const index = path.join(dist, "index.html");
    if (!fs.existsSync(index)) return new Response("Not found", { status: 404 });
    return new Response(fs.readFileSync(index), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const ext = path.extname(target).toLowerCase();
  return new Response(fs.readFileSync(target), {
    headers: {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
    },
  });
}
