import { NextResponse } from "next/server";
import { listAssets } from "@/lib/projects";
import { assertProjectAccess, accessDenied } from "@/lib/access";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  const type = new URL(req.url).searchParams.get("type") || "all";
  return NextResponse.json({ assets: listAssets(id, type) });
}
