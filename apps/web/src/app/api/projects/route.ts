import { NextResponse } from "next/server";
import { createProject, listProjects, toPublicProject } from "@/lib/projects";
import { ensureVisitorId, visitorCookieHeader } from "@/lib/visitor";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const { visitorId, isNew } = ensureVisitorId(req);
  const res = NextResponse.json({ projects: listProjects(visitorId) });
  if (isNew) res.headers.append("Set-Cookie", visitorCookieHeader(visitorId));
  return res;
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { visitorId, isNew } = ensureVisitorId(req);
  const project = createProject(typeof body.title === "string" ? body.title : "", visitorId);
  const res = NextResponse.json({ project: toPublicProject(project) });
  if (isNew) res.headers.append("Set-Cookie", visitorCookieHeader(visitorId));
  return res;
}
