import { NextResponse } from "next/server";
import { cancelRun } from "@/lib/projects";
import { assertProjectAccess, accessDenied } from "@/lib/access";
import { limitExpensive } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  return NextResponse.json(cancelRun(id));
}
