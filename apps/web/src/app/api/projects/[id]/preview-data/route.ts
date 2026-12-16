import { NextResponse } from "next/server";
import { getPreviewData, setPreviewData } from "@/lib/projects";

export const runtime = "nodejs";

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return NextResponse.json(getPreviewData(id));
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json();
  setPreviewData(id, body);
  return NextResponse.json({ ok: true });
}
