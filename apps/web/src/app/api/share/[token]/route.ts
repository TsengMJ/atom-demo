import { NextResponse } from "next/server";
import { getProjectByShare } from "@/lib/projects";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const project = getProjectByShare(token);
  if (!project) {
    return NextResponse.json({ error: { code: "not_found", message: "Invalid share link" } }, { status: 404 });
  }
  return NextResponse.redirect(new URL(`/projects/${project.id}`, req.url));
}
