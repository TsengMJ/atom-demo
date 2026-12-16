import { NextResponse } from "next/server";
import { getPreviewData, setPreviewData } from "@/lib/projects";
import { assertProjectAccess, assertOwnerWrite, accessDenied } from "@/lib/access";
import { limitExpensive } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);
  return NextResponse.json(getPreviewData(id));
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertOwnerWrite(req, id);
  if (!access.ok) return accessDenied(access);

  const body = await req.json();
  setPreviewData(id, body);
  return NextResponse.json({ ok: true });
}
