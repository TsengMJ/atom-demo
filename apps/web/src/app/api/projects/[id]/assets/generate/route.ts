import { NextResponse } from "next/server";
import { generateAssetForProject } from "@/lib/projects";
import { assertProjectAccess, accessDenied } from "@/lib/access";
import { limitExpensive } from "@/lib/rate-limit";

export const runtime = "nodejs";

function isLocalOrTool(req: Request) {
  const host = req.headers.get("host") || "";
  const secret = process.env.RELAY_INTERNAL_TOOL_SECRET || "";
  const provided = req.headers.get("x-relay-tool-secret") || "";
  if (secret && provided && secret === provided) return true;
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
}

/** Internal/tool endpoint — not for anonymous public abuse (B2). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isLocalOrTool(req)) {
    return NextResponse.json(
      { error: { code: "forbidden", message: "asset generate is internal-only" } },
      { status: 403 }
    );
  }
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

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
