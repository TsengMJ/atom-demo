import { subscribe } from "@/lib/sse";
import { assertProjectAccess, accessDenied } from "@/lib/access";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  const stream = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      const send = (payload: unknown) => {
        controller.enqueue(enc.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      send({ event: "connected", data: { projectId: id } });
      const unsub = subscribe(id, send);
      const ping = setInterval(() => {
        controller.enqueue(enc.encode(`: ping\n\n`));
      }, 15000);
      const cancel = () => {
        clearInterval(ping);
        unsub();
        try {
          controller.close();
        } catch {
          /* ignore */
        }
      };
      // @ts-expect-error attach
      controller._cancel = cancel;
    },
    cancel() {
      // handled above when possible
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
