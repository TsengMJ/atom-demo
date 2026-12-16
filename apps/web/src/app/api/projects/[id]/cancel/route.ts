import { NextResponse } from "next/server";
import { cancelRun } from "@/lib/projects";

export const runtime = "nodejs";

export async function POST(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return NextResponse.json(cancelRun(id));
}
