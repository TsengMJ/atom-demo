import { NextResponse } from "next/server";
import { postMessage } from "@/lib/projects";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json();
  const idempotencyKey =
    req.headers.get("idempotency-key") ||
    (typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined);
  try {
    const result = postMessage(id, String(body.text || ""), idempotencyKey);
    return NextResponse.json(result);
  } catch (e) {
    const err = e as Error & { code?: string };
    const status = err.code === "validation_error" ? 400 : err.code === "busy" ? 409 : 500;
    return NextResponse.json({ error: { code: err.code || "error", message: err.message } }, { status });
  }
}
