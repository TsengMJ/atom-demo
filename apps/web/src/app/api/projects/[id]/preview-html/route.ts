import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { assertProjectAccess, accessDenied } from "@/lib/access";
import { hasFrontendDist } from "@/lib/frontend-build";
import { ensurePreviewMatchesIdea } from "@/lib/projects";

export const runtime = "nodejs";

/** Legacy HTML shell only. Prefer `/app` (Vite dist) when present. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  if (hasFrontendDist(access.project.workspace_path)) {
    // Use index.html so relative ./assets resolve under /app/ (trailing /app/ 308-strips slash).
    return NextResponse.json(
      { mode: "app", path: `/api/projects/${id}/app/index.html` },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  ensurePreviewMatchesIdea(id);

  const file = path.join(access.project.workspace_path, "preview.html");
  if (!fs.existsSync(file)) {
    return new NextResponse(
      `<!doctype html><html><body style="font-family:system-ui;padding:40px;color:#737373;text-align:center"><h1 style="color:#111">Preview empty</h1><p>Confirm scope and wait for build.</p></body></html>`,
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
  return new NextResponse(fs.readFileSync(file, "utf8"), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
