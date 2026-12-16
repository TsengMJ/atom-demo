import { NextResponse } from "next/server";
import { generateAssetForProject } from "@/lib/projects";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json();
  try {
    const asset = await generateAssetForProject(
      id,
      String(body.prompt || "minimal icon"),
      String(body.filename || `asset-${Date.now()}.png`)
    );
    return NextResponse.json({ asset });
  } catch (e) {
    return NextResponse.json(
      { error: { code: "asset_generation_failed", message: e instanceof Error ? e.message : String(e) } },
      { status: 502 }
    );
  }
}
