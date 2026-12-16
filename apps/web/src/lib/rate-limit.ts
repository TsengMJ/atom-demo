/** Simple in-memory rate limit + run concurrency (decision 3B). */

type HitBucket = number[];

const hits = new Map<string, HitBucket>();
const runSlots = new Map<string, number>(); // ip -> active implement count

let globalRuns = 0;

export function clientIp(req: Request): string {
  const xf = req.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0]?.trim() || "unknown";
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  return "local";
}

/** Returns null if allowed, or retry-after seconds. */
export function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  const bucket = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (bucket.length >= limit) {
    const oldest = bucket[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    hits.set(key, bucket);
    return { ok: false, retryAfterSec };
  }
  bucket.push(now);
  hits.set(key, bucket);
  return { ok: true };
}

const MAX_GLOBAL_RUNS = Number(process.env.RELAY_MAX_GLOBAL_RUNS || 3);
const MAX_IP_RUNS = Number(process.env.RELAY_MAX_IP_RUNS || 1);

function runSlotBusyReason(kind: "ip" | "global"): string {
  if (kind === "ip") {
    if (MAX_IP_RUNS <= 1) {
      return "目前已有其他專案正在建置中。同一時間只能進行一個建置，請等它完成後再開始。";
    }
    return `目前已有 ${MAX_IP_RUNS} 個專案正在建置中（已達上限）。請等其中一個完成後再開始。`;
  }
  return "伺服器建置名額已滿，請稍候再試。";
}

export function tryAcquireRunSlot(ip: string): { ok: true; release: () => void } | { ok: false; reason: string } {
  const mine = runSlots.get(ip) || 0;
  if (globalRuns >= MAX_GLOBAL_RUNS) {
    return { ok: false, reason: runSlotBusyReason("global") };
  }
  if (mine >= MAX_IP_RUNS) {
    return { ok: false, reason: runSlotBusyReason("ip") };
  }
  globalRuns += 1;
  runSlots.set(ip, mine + 1);
  let released = false;
  return {
    ok: true,
    release: () => {
      if (released) return;
      released = true;
      globalRuns = Math.max(0, globalRuns - 1);
      const n = (runSlots.get(ip) || 1) - 1;
      if (n <= 0) runSlots.delete(ip);
      else runSlots.set(ip, n);
    },
  };
}

/** Expensive write endpoints: messages / confirm / retry / intent */
export function limitExpensive(req: Request): Response | null {
  const ip = clientIp(req);
  const r = rateLimit(`exp:${ip}`, Number(process.env.RELAY_RATE_LIMIT || 30), 60_000);
  if (r.ok) return null;
  return Response.json(
    { error: { code: "rate_limited", message: "Too many requests", retryAfterSec: r.retryAfterSec } },
    { status: 429, headers: { "Retry-After": String(r.retryAfterSec) } }
  );
}
