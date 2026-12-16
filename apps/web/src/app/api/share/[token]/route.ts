import { NextResponse } from "next/server";
import { getProjectByShare } from "@/lib/projects";
import { SHARE_COOKIE, shareCookieHeader, readShareTokens } from "@/lib/access";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const project = getProjectByShare(token);
  if (!project) {
    return NextResponse.json({ error: { code: "not_found", message: "Invalid share link" } }, { status: 404 });
  }
  const existing = [...readShareTokens(req)];
  if (!existing.includes(token)) existing.push(token);
  const res = NextResponse.redirect(new URL(`/projects/${project.id}`, req.url));
  res.headers.append("Set-Cookie", shareCookieHeader(existing));
  // Ensure cookie name documented for debugging
  void SHARE_COOKIE;
  return res;
}
