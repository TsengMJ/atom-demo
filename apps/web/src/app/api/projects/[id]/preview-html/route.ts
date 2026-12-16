import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { getProject } from "@/lib/projects";

export const runtime = "nodejs";

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const project = getProject(id);
  if (!project) return new NextResponse("Not found", { status: 404 });
  const file = path.join(project.workspace_path, "preview.html");
  if (!fs.existsSync(file)) {
    return new NextResponse(
      `<!doctype html><html><body style="font-family:system-ui;padding:40px;color:#737373;text-align:center"><h1 style="color:#111">Preview empty</h1><p>Confirm scope and wait for build.</p></body></html>`,
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
  return new NextResponse(fs.readFileSync(file, "utf8"), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
