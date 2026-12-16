import { NextResponse } from "next/server";
import {
  createSessionToken,
  isAuthEnabled,
  sessionCookieHeader,
  toPublicUser,
  verifyInviteCode,
  verifyPassword,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!isAuthEnabled()) {
    return NextResponse.json(
      { error: { code: "auth_not_configured", message: "Set RELAY_AUTH_USERS to enable login" } },
      { status: 503 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const inviteCode = typeof body.inviteCode === "string" ? body.inviteCode : "";
  const username = typeof body.username === "string" ? body.username : "";
  const password = typeof body.password === "string" ? body.password : "";

  let cred = null;
  if (inviteCode.trim()) {
    cred = verifyInviteCode(inviteCode);
  } else if (username.trim() && password) {
    cred = verifyPassword(username, password);
  } else {
    return NextResponse.json({ error: { code: "invalid_body", message: "Provide inviteCode or username+password" } }, { status: 400 });
  }

  if (!cred) {
    return NextResponse.json({ error: { code: "invalid_credentials", message: "Invalid credentials" } }, { status: 401 });
  }

  const token = createSessionToken(cred.id);
  const res = NextResponse.json({ user: toPublicUser(cred) });
  res.headers.append("Set-Cookie", sessionCookieHeader(token));
  return res;
}
