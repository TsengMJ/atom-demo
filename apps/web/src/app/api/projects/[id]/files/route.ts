import { NextResponse } from "next/server";
import { listFiles, readFileSafe, writeFileSafe } from "@/lib/projects";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const rel = url.searchParams.get("path") || "";
  const asFile = url.searchParams.get("file");
  try {
    if (asFile) {
      return NextResponse.json({ path: asFile, content: readFileSafe(id, asFile) });
    }
    return NextResponse.json({ entries: listFiles(id, rel) });
  } catch (e) {
    return NextResponse.json(
      { error: { code: "error", message: e instanceof Error ? e.message : String(e) } },
      { status: 400 }
    );
  }
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json();
  try {
    const result = writeFileSafe(id, String(body.path), String(body.content ?? ""));
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: { code: "error", message: e instanceof Error ? e.message : String(e) } },
      { status: 400 }
    );
  }
}
