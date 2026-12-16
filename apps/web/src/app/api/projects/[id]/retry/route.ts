import { NextResponse } from "next/server";
import { retryFailed } from "@/lib/projects";
import { assertOwnerWrite, accessDenied, readActorId } from "@/lib/access";
import { clientIp, limitExpensive, tryAcquireRunSlot } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertOwnerWrite(req, id);
  if (!access.ok) return accessDenied(access);

  const slot = tryAcquireRunSlot(clientIp(req));
  if (!slot.ok) {
    return NextResponse.json(
      { error: { code: "concurrency_limited", message: slot.reason } },
      { status: 429 }
    );
  }

  try {
    return NextResponse.json(
      retryFailed(id, { onImplementDone: slot.release, actorId: readActorId(req) })
    );
  } catch (e) {
    slot.release();
    const err = e as Error & { code?: string };
    const status = err.code === "busy" ? 409 : 400;
    return NextResponse.json(
      { error: { code: err.code || "error", message: err.message } },
      { status }
    );
  }
}
