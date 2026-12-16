import { NextResponse } from "next/server";
import { confirmRun } from "@/lib/projects";
import { assertProjectAccess, accessDenied } from "@/lib/access";
import { clientIp, limitExpensive, tryAcquireRunSlot } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitExpensive(req);
  if (limited) return limited;

  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  const slot = tryAcquireRunSlot(clientIp(req));
  if (!slot.ok) {
    return NextResponse.json(
      { error: { code: "concurrency_limited", message: slot.reason } },
      { status: 429 }
    );
  }

  try {
    return NextResponse.json(confirmRun(id, { onImplementDone: slot.release }));
  } catch (e) {
    slot.release();
    return NextResponse.json(
      { error: { code: "error", message: e instanceof Error ? e.message : String(e) } },
      { status: 400 }
    );
  }
}
