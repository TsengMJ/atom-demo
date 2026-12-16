import { NextResponse } from "next/server";
import { confirmRun } from "@/lib/projects";

export const runtime = "nodejs";

export async function POST(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    return NextResponse.json(confirmRun(id));
  } catch (e) {
    return NextResponse.json(
      { error: { code: "error", message: e instanceof Error ? e.message : String(e) } },
      { status: 400 }
    );
  }
}
