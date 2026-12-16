import { getProject, type ProjectRow } from "@/lib/projects";
import { readVisitorId } from "@/lib/visitor";
import { isAuthEnabled, readSessionUserId } from "@/lib/auth";

export const SHARE_COOKIE = "relay_shares";

export function readShareTokens(req: Request): Set<string> {
  const raw = req.headers.get("cookie") || "";
  const match = raw.match(new RegExp(`(?:^|;\\s*)${SHARE_COOKIE}=([^;]+)`));
  const value = match?.[1] ? decodeURIComponent(match[1]) : "";
  const fromCookie = value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const url = new URL(req.url);
  const fromQuery = url.searchParams.get("share");
  const fromHeader = req.headers.get("x-relay-share");
  const set = new Set(fromCookie);
  if (fromQuery) set.add(fromQuery.trim());
  if (fromHeader) set.add(fromHeader.trim());
  return set;
}

export function shareCookieHeader(tokens: string[]): string {
  const unique = [...new Set(tokens.filter(Boolean))].slice(-20);
  const secure = process.env.NODE_ENV === "production" || process.env.RELAY_SECURE_COOKIES === "1";
  return `${SHARE_COOKIE}=${encodeURIComponent(unique.join(","))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${
    secure ? "; Secure" : ""
  }`;
}

export function appendShareToken(existingCookieHeader: string | null, token: string): string {
  const current: string[] = [];
  if (existingCookieHeader) {
    const m = existingCookieHeader.match(new RegExp(`(?:^|;\\s*)${SHARE_COOKIE}=([^;]+)`));
    if (m?.[1]) {
      current.push(
        ...decodeURIComponent(m[1])
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
    }
  }
  current.push(token);
  return shareCookieHeader(current);
}

export type AccessOk = { ok: true; project: ProjectRow; via: "owner" | "share" | "legacy" };
export type AccessErr = { ok: false; status: number; code: string; message: string };

/** Resolve acting user id: session (auth mode) or visitor cookie (dev without RELAY_AUTH_USERS). */
export function readActorId(req: Request): string | null {
  if (isAuthEnabled()) return readSessionUserId(req);
  return readVisitorId(req);
}

/** Owner session/visitor or valid share token required for project APIs. */
export function assertProjectAccess(req: Request, projectId: string): AccessOk | AccessErr {
  const project = getProject(projectId);
  if (!project) return { ok: false, status: 404, code: "not_found", message: "Project not found" };

  const actorId = readActorId(req);
  if (actorId && project.owner_visitor_id && project.owner_visitor_id === actorId) {
    return { ok: true, project, via: "owner" };
  }

  const shares = readShareTokens(req);
  if (shares.has(project.share_token)) {
    return { ok: true, project, via: "share" };
  }

  // Legacy open access only when auth gate is OFF (local dev without RELAY_AUTH_USERS)
  if (!isAuthEnabled() && !project.owner_visitor_id) {
    return { ok: true, project, via: "legacy" };
  }

  return {
    ok: false,
    status: 403,
    code: "forbidden",
    message: "Owner or share access required",
  };
}

export function accessDenied(err: AccessErr) {
  return Response.json({ error: { code: err.code, message: err.message } }, { status: err.status });
}

/**
 * CSRF defense for cookie-authenticated mutations: when browser sends Origin,
 * it must match this Host or RELAY_PUBLIC_ORIGIN. Missing Origin (curl/CLI) allowed.
 */
export function assertCsrf(req: Request): AccessErr | null {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;

  const origin = req.headers.get("origin");
  if (!origin) return null;

  const host = req.headers.get("host");
  const allowed: string[] = [];
  if (host) {
    allowed.push(`https://${host}`, `http://${host}`);
  }
  const pub = (process.env.RELAY_PUBLIC_ORIGIN || "").trim().replace(/\/$/, "");
  if (pub) allowed.push(pub);

  try {
    const o = new URL(origin);
    const ok = allowed.some((a) => {
      try {
        const u = new URL(a);
        return u.protocol === o.protocol && u.host === o.host;
      } catch {
        return false;
      }
    });
    if (ok) return null;
  } catch {
    /* fall through */
  }

  return {
    ok: false,
    status: 403,
    code: "csrf_rejected",
    message: "Origin does not match host",
  };
}

/** Mutations require owner (or legacy); share tokens are read-only (FR-017 / US0 AS6). */
export function assertOwnerWrite(req: Request, projectId: string): AccessOk | AccessErr {
  const csrf = assertCsrf(req);
  if (csrf) return csrf;

  const access = assertProjectAccess(req, projectId);
  if (!access.ok) return access;
  if (access.via === "share") {
    return {
      ok: false,
      status: 403,
      code: "forbidden",
      message: "Share links are read-only",
    };
  }
  return access;
}
