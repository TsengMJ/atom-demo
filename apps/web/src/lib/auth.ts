import crypto from "crypto";

export const SESSION_COOKIE = "relay_session";

export type AccessCredential = {
  id: string;
  username?: string | null;
  /** Dev plaintext; prefer passwordHash in production. */
  password?: string | null;
  passwordHash?: string | null;
  inviteCode?: string | null;
  displayName?: string | null;
};

export type PublicUser = {
  id: string;
  displayName: string;
  accountLabel: string;
};

type SessionPayload = {
  userId: string;
  issuedAt: number;
  expiresAt: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 7 * DAY_MS;

const WEAK_AUTH_SECRETS = new Set([
  "",
  "relay-dev-secret-change-me",
  "change-me",
  "change-me-in-prod",
]);

/**
 * When RELAY_AUTH_USERS is set, require a strong RELAY_AUTH_SECRET (industry fail-fast).
 * Weak/default secrets must not mint or verify sessions.
 */
export function assertAuthSecretConfigured(): void {
  if (!isAuthEnabled()) return;
  const s = (process.env.RELAY_AUTH_SECRET || "").trim();
  if (!s || WEAK_AUTH_SECRETS.has(s) || s.length < 16) {
    throw new Error(
      "RELAY_AUTH_SECRET must be a strong secret (≥16 chars, not a placeholder) when RELAY_AUTH_USERS is enabled"
    );
  }
}

function authSecret(): string {
  assertAuthSecretConfigured();
  return (process.env.RELAY_AUTH_SECRET || "").trim();
}

function hashPassword(password: string): string {
  const salt = process.env.RELAY_AUTH_SALT || "relay-salt";
  return crypto.createHash("sha256").update(`${salt}:${password}`).digest("hex");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/** Auth gate active when RELAY_AUTH_USERS is a non-empty JSON array. */
export function isAuthEnabled(): boolean {
  return loadCredentials().length > 0;
}

export function loadCredentials(): AccessCredential[] {
  const raw = process.env.RELAY_AUTH_USERS?.trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is Record<string, unknown> => x && typeof x === "object")
      .map((x) => ({
        id: String(x.id || "").trim(),
        username: x.username != null ? String(x.username) : null,
        password: x.password != null ? String(x.password) : null,
        passwordHash: x.passwordHash != null ? String(x.passwordHash) : null,
        inviteCode: x.inviteCode != null ? String(x.inviteCode) : null,
        displayName: x.displayName != null ? String(x.displayName) : null,
      }))
      .filter((c) => c.id.length > 0);
  } catch {
    return [];
  }
}

export function toPublicUser(c: AccessCredential): PublicUser {
  const accountLabel = c.username?.trim() || (c.inviteCode ? "邀請使用者" : c.id);
  return {
    id: c.id,
    displayName: (c.displayName || accountLabel).slice(0, 40),
    accountLabel,
  };
}

export function verifyInviteCode(inviteCode: string): AccessCredential | null {
  const code = inviteCode.trim();
  if (!code) return null;
  for (const c of loadCredentials()) {
    if (c.inviteCode && timingSafeEqualStr(c.inviteCode, code)) return c;
  }
  return null;
}

export function verifyPassword(username: string, password: string): AccessCredential | null {
  const u = username.trim();
  if (!u || !password) return null;
  const c = loadCredentials().find((x) => x.username && x.username === u);
  if (!c) return null;
  if (c.passwordHash) {
    if (timingSafeEqualStr(c.passwordHash, hashPassword(password))) return c;
    return null;
  }
  if (c.password != null && timingSafeEqualStr(c.password, password)) return c;
  return null;
}

function signSession(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", authSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expect = crypto.createHmac("sha256", authSecret()).update(body).digest("base64url");
  if (!timingSafeEqualStr(sig, expect)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (!payload.userId || !payload.expiresAt) return null;
    if (Date.now() > payload.expiresAt) return null;
    return payload;
  } catch {
    return null;
  }
}

export function createSessionToken(userId: string): string {
  const now = Date.now();
  return signSession({ userId, issuedAt: now, expiresAt: now + SESSION_TTL_MS });
}

export function sessionCookieHeader(token: string): string {
  const secure = process.env.NODE_ENV === "production" || process.env.RELAY_SECURE_COOKIES === "1";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(
    SESSION_TTL_MS / 1000
  )}${secure ? "; Secure" : ""}`;
}

export function clearSessionCookieHeader(): string {
  const secure = process.env.NODE_ENV === "production" || process.env.RELAY_SECURE_COOKIES === "1";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

export function readSessionToken(req: Request): string | null {
  const raw = req.headers.get("cookie") || "";
  const match = raw.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  const token = match?.[1] ? decodeURIComponent(match[1]) : "";
  return token || null;
}

export function readSessionUserId(req: Request): string | null {
  const token = readSessionToken(req);
  if (!token) return null;
  const payload = verifySessionToken(token);
  return payload?.userId || null;
}

export function getCredentialById(id: string): AccessCredential | null {
  return loadCredentials().find((c) => c.id === id) || null;
}

export function requireSessionUser(req: Request): { ok: true; userId: string } | { ok: false; status: 401; code: string; message: string } {
  if (!isAuthEnabled()) {
    return { ok: false, status: 401, code: "auth_not_configured", message: "Auth is not configured" };
  }
  const userId = readSessionUserId(req);
  if (!userId) {
    return { ok: false, status: 401, code: "unauthorized", message: "Login required" };
  }
  return { ok: true, userId };
}

/** Edge-safe: parse session from cookie header string (middleware). */
export function readSessionUserIdFromCookieHeader(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  const token = match?.[1] ? decodeURIComponent(match[1]) : "";
  if (!token) return null;
  return verifySessionToken(token)?.userId || null;
}
