import { NextResponse } from "next/server";
import { createProject, listProjects, toPublicProject } from "@/lib/projects";
import { ensureVisitorId, visitorCookieHeader } from "@/lib/visitor";
import { isAuthEnabled, readSessionUserId } from "@/lib/auth";
import { assertCsrf, accessDenied } from "@/lib/access";

export const runtime = "nodejs";

export async function GET(req: Request) {
  if (isAuthEnabled()) {
    const userId = readSessionUserId(req);
    if (!userId) {
      return NextResponse.json({ error: { code: "unauthorized", message: "Login required" } }, { status: 401 });
    }
    return NextResponse.json({ projects: listProjects(userId) });
  }

  const { visitorId, isNew } = ensureVisitorId(req);
  const res = NextResponse.json({ projects: listProjects(visitorId) });
  if (isNew) res.headers.append("Set-Cookie", visitorCookieHeader(visitorId));
  return res;
}

export async function POST(req: Request) {
  const csrf = assertCsrf(req);
  if (csrf) return accessDenied(csrf);

  const body = await req.json().catch(() => ({}));

  if (isAuthEnabled()) {
    const userId = readSessionUserId(req);
    if (!userId) {
      return NextResponse.json({ error: { code: "unauthorized", message: "Login required" } }, { status: 401 });
    }
    const project = createProject(
      typeof body.title === "string" ? body.title : "",
      userId,
      typeof body.abVariant === "string" ? body.abVariant : body.ab_variant
    );
    return NextResponse.json({ project: toPublicProject(project) });
  }

  const { visitorId, isNew } = ensureVisitorId(req);
  const project = createProject(
    typeof body.title === "string" ? body.title : "",
    visitorId,
    typeof body.abVariant === "string" ? body.abVariant : body.ab_variant
  );
  const res = NextResponse.json({ project: toPublicProject(project) });
  if (isNew) res.headers.append("Set-Cookie", visitorCookieHeader(visitorId));
  return res;
}
