import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { listAssets } from "@/lib/projects";
import { assertInsideWorkspace } from "@/lib/paths";
import { assertProjectAccess, accessDenied } from "@/lib/access";

export const runtime = "nodejs";

function contentTypeFor(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".gif") return "image/gif";
  if (ext === ".webp") return "image/webp";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  return "application/octet-stream";
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  const url = new URL(req.url);
  const name = url.searchParams.get("name") || "";

  const asset = listAssets(id).find((a) => a.filename === name);
  const full = assertInsideWorkspace(
    access.project.workspace_path,
    path.join(access.project.workspace_path, "assets", path.basename(name))
  );
  if (!fs.existsSync(full)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const buf = fs.readFileSync(full);
  const mock = (asset as { mock?: boolean } | undefined)?.mock;
  return new NextResponse(buf, {
    headers: {
      "Content-Type": contentTypeFor(name),
      "Cache-Control": "no-store",
      ...(mock ? { "X-Relay-Asset-Mock": "1" } : {}),
    },
  });
}
