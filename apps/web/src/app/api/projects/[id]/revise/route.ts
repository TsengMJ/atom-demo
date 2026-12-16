import { NextResponse } from "next/server";
import { reviseAwaitingConfirm } from "@/lib/projects";
import { assertProjectAccess, accessDenied } from "@/lib/access";
import { limitExpensive } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  const result = reviseAwaitingConfirm(id);
  if (!result.ok) {
    return NextResponse.json(
      { error: { code: "no_awaiting_confirm", message: "Nothing to revise" } },
      { status: 409 }
    );
  }
  return NextResponse.json(result);
}
