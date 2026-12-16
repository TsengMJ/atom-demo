import { assertProjectAccess, accessDenied } from "@/lib/access";

export const runtime = "nodejs";

/**
 * Proxy Preview app API calls to the workspace Node backend (default :8787).
 * Avoids HTTPS→HTTP mixed-content blocks when Relay serves frontend/dist.
 */
async function proxy(req: Request, ctx: { params: Promise<{ id: string; path?: string[] }> }) {
  const { id, path: parts } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  const port = Number(process.env.RELAY_PROJECT_API_PORT || 8787);
  const suffix = (parts || []).join("/");
  const incoming = new URL(req.url);
  const target = `http://127.0.0.1:${port}/${suffix}${incoming.search}`;

  const headers = new Headers();
  const pass = ["content-type", "x-cart-id", "authorization", "accept"];
  for (const h of pass) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }

  let body: ArrayBuffer | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    body = await req.arrayBuffer();
  }

  try {
    const res = await fetch(target, { method: req.method, headers, body, redirect: "manual" });
    const outHeaders = new Headers();
    const ct = res.headers.get("content-type");
    if (ct) outHeaders.set("content-type", ct);
    outHeaders.set("cache-control", "no-store");
    return new Response(await res.arrayBuffer(), { status: res.status, headers: outHeaders });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json(
      { error: `backend_unreachable: ${message}. Is the project API on :${port}?` },
      { status: 502 }
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
