import { NextResponse } from "next/server";
import {
  getPublicProject,
  listMessages,
  listAssets,
  getPreviewData,
  latestRun,
} from "@/lib/projects";

export const runtime = "nodejs";

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const project = getPublicProject(id);
  if (!project) {
    return NextResponse.json({ error: { code: "not_found", message: "Project not found" } }, { status: 404 });
  }
  const run = latestRun(id) || null;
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
    messages: listMessages(id),
    assets: listAssets(id),
    previewData: getPreviewData(id),
  });
}
