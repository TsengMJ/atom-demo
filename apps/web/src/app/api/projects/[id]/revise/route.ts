import { NextResponse } from "next/server";
import { reviseAwaitingConfirm } from "@/lib/projects";

export const runtime = "nodejs";

export async function POST(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const result = reviseAwaitingConfirm(id);
  if (!result.ok) {
    return NextResponse.json(
      { error: { code: "no_awaiting_confirm", message: "Nothing to revise" } },
      { status: 409 }
    );
  }
  return NextResponse.json(result);
}
