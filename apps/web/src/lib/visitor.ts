import { ulid } from "ulid";

export const VISITOR_COOKIE = "relay_vid";

export function readVisitorId(req: Request): string | null {
  const raw = req.headers.get("cookie") || "";
  const match = raw.match(new RegExp(`(?:^|;\\s*)${VISITOR_COOKIE}=([^;]+)`));
  const id = match?.[1]?.trim();
  return id || null;
}

export function ensureVisitorId(req: Request): { visitorId: string; isNew: boolean } {
  const existing = readVisitorId(req);
  if (existing) return { visitorId: existing, isNew: false };
  return { visitorId: ulid().toLowerCase(), isNew: true };
}

export function visitorCookieHeader(visitorId: string): string {
  const secure = process.env.NODE_ENV === "production" || process.env.RELAY_SECURE_COOKIES === "1";
  return `${VISITOR_COOKIE}=${visitorId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${
    secure ? "; Secure" : ""
  }`;
}
