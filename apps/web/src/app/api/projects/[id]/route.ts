import { NextResponse } from "next/server";
import {
  getPublicProject,
  listMessages,
  listAssets,
  getPreviewData,
  latestRun,
  setProjectTitle,
  deleteProject,
} from "@/lib/projects";
import { getAssetPipelineReadiness } from "@/lib/asset-pipeline";
import { STARTERS } from "@/lib/starters";
import { assertProjectAccess, accessDenied } from "@/lib/access";
import { limitExpensive } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  const project = getPublicProject(id);
  if (!project) {
    return NextResponse.json({ error: { code: "not_found", message: "Project not found" } }, { status: 404 });
  }
  const run = latestRun(id) || null;
  const messages = listMessages(id);
  const emptyChat = !messages.some((m) => m.role === "user");
  const publicRun = run
    ? {
        id: run.id,
        project_id: run.project_id,
        trigger: run.trigger,
        status: run.status,
        current_stage: run.current_stage,
        error_summary: run.error_summary,
        created_at: run.created_at,
        finished_at: run.finished_at,
      }
    : null;
  return NextResponse.json({
    project,
    run: publicRun,
    messages,
    assets: listAssets(id),
    previewData: getPreviewData(id),
    ui: {
      emptyChat,
      starters: STARTERS,
    },
    assetPipeline: { ready: getAssetPipelineReadiness().ready, provider: "higgsfield" as const },
  });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  try {
    const body = await req.json().catch(() => ({}));
    if (typeof body.title !== "string") {
      return NextResponse.json(
        { error: { code: "validation_error", message: "title is required" } },
        { status: 400 }
      );
    }
    const project = setProjectTitle(id, body.title);
    return NextResponse.json({ project });
  } catch (e) {
    const err = e as Error & { code?: string };
    const status = err.code === "not_found" ? 404 : err.code === "validation_error" ? 400 : 500;
    return NextResponse.json({ error: { code: err.code || "error", message: err.message } }, { status });
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);
  // Share links can view/edit preview; only owner (or legacy) may delete
  if (access.via === "share") {
    return NextResponse.json(
      { error: { code: "forbidden", message: "Only the project owner can delete" } },
      { status: 403 }
    );
  }

  try {
    return NextResponse.json(deleteProject(id));
  } catch (e) {
    const err = e as Error & { code?: string };
    const status = err.code === "not_found" ? 404 : 500;
    return NextResponse.json({ error: { code: err.code || "error", message: err.message } }, { status });
  }
}
