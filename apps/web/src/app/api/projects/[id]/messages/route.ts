import { NextResponse } from "next/server";
import { postMessage, setMessageRequestContext } from "@/lib/projects";
import { assertOwnerWrite, accessDenied } from "@/lib/access";
import { limitExpensive } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertOwnerWrite(req, id);
  if (!access.ok) return accessDenied(access);

  const body = await req.json();
  const idempotencyKey =
    req.headers.get("idempotency-key") ||
    (typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined);
  // Accept contract field `body` and UI field `text` (002 http-api uses `body`).
  const text = String(body.text ?? body.body ?? "");
  setMessageRequestContext(req);
  try {
    const result = postMessage(id, text, idempotencyKey);
    return NextResponse.json(result);
  } catch (e) {
    const err = e as Error & { code?: string };
    const status =
      err.code === "validation_error"
        ? 400
        : err.code === "busy"
          ? 409
          : err.code === "concurrency_limited"
            ? 429
            : 500;
    return NextResponse.json({ error: { code: err.code || "error", message: err.message } }, { status });
  } finally {
    setMessageRequestContext(null);
  }
}
