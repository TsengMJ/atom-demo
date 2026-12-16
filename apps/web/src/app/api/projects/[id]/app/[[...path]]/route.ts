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

  const share =
    new URL(req.url).searchParams.get("share")?.trim() ||
    (access.via === "share" ? access.project.share_token : "") ||
    "";

  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    // SPA fallback
    const index = path.join(dist, "index.html");
    if (!fs.existsSync(index)) return new Response("Not found", { status: 404 });
    return htmlResponse(id, fs.readFileSync(index, "utf8"), share || access.project.share_token);
  }

  const ext = path.extname(target).toLowerCase();
  if (ext === ".html") {
    return htmlResponse(id, fs.readFileSync(target, "utf8"), share || access.project.share_token);
  }
  return new Response(fs.readFileSync(target), {
    headers: {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Ensure Vite relative ./assets resolve under /app/.
 * Also stamp share= onto asset URLs — Preview iframe often cannot send session cookies
 * (sandbox / opaque), so without this JS/CSS 403 and Preview stays blank.
 */
function htmlResponse(projectId: string, html: string, shareToken: string) {
  const baseHref = `/api/projects/${projectId}/app/`;
  let out = /<base\s/i.test(html)
    ? html
    : html.replace(/<head([^>]*)>/i, `<head$1><base href="${baseHref}">`);
  const q = shareToken ? `share=${encodeURIComponent(shareToken)}` : "";
  if (q) {
    out = out.replace(
      /\b(src|href)=["'](\.\/assets\/[^"']+)["']/gi,
      (_m, attr: string, url: string) => {
        const join = url.includes("?") ? "&" : "?";
        return `${attr}="${url}${join}${q}"`;
      }
    );
    // Let the SPA attach x-relay-share on API fetches (iframe often lacks session cookies).
    const boot = `<script>window.__RELAY_SHARE__=${JSON.stringify(shareToken)};</script>`;
    out = out.replace(/<head([^>]*)>/i, `<head$1>${boot}`);
  }
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  return new Response(out, { headers });
}
