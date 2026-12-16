import { NextResponse } from "next/server";
import { getAssetPipelineReadiness } from "@/lib/asset-pipeline";

export const runtime = "nodejs";

/** Ops readiness — localhost / loopback only (B5). */
export async function GET(req: Request) {
  const host = req.headers.get("host") || "";
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
    return NextResponse.json({ error: { code: "forbidden", message: "ops localhost only" } }, { status: 403 });
  }
  return NextResponse.json(getAssetPipelineReadiness());
}
