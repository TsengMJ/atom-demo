import { NextResponse } from "next/server";
import { confirmIntent } from "@/lib/projects";
import { assertProjectAccess, accessDenied } from "@/lib/access";
import { limitExpensive } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  try {
    const body = await req.json();
    const result = confirmIntent(id, String(body.messageId || ""), Boolean(body.confirm));
    return NextResponse.json(result);
  } catch (e) {
    const err = e as Error & { code?: string };
    const status = err.code === "not_found" ? 404 : 400;
    return NextResponse.json({ error: { code: err.code || "error", message: err.message } }, { status });
  }
}
