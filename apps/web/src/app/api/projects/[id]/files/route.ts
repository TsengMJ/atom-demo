import { NextResponse } from "next/server";
import {
  listFiles,
  listProjectCodeFiles,
  preferredCodeFile,
  readFileSafe,
  writeFileSafe,
} from "@/lib/projects";
import { assertProjectAccess, assertOwnerWrite, accessDenied } from "@/lib/access";
import { limitExpensive } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  const url = new URL(req.url);
  const rel = url.searchParams.get("path") || "";
  const asFile = url.searchParams.get("file");
  const tree = url.searchParams.get("tree");
  try {
    if (asFile) {
      return NextResponse.json({ path: asFile, content: readFileSafe(id, asFile) });
    }
    if (tree === "1" || tree === "true") {
      const entries = listProjectCodeFiles(id);
      return NextResponse.json({ entries, preferred: preferredCodeFile(id) });
    }
    return NextResponse.json({ entries: listFiles(id, rel) });
  } catch (e) {
    const err = e as Error & { code?: string };
    const status = err.code === "forbidden" ? 403 : err.message === "not_found" ? 404 : 400;
    return NextResponse.json(
      { error: { code: err.code || "error", message: err.message || String(e) } },
      { status }
    );
  }
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertOwnerWrite(req, id);
  if (!access.ok) return accessDenied(access);

  const body = await req.json();
  try {
    const result = writeFileSafe(id, String(body.path), String(body.content ?? ""));
    return NextResponse.json(result);
  } catch (e) {
    const err = e as Error & { code?: string };
    const status = err.code === "forbidden" ? 403 : 400;
    return NextResponse.json(
      { error: { code: err.code || "error", message: err.message || String(e) } },
      { status }
    );
  }
}
