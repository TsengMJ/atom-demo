import { NextResponse } from "next/server";
import { getCredentialById, isAuthEnabled, readSessionUserId, toPublicUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: Request) {
  if (!isAuthEnabled()) {
    return NextResponse.json({ authEnabled: false, user: null });
  }
  const userId = readSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ authEnabled: true, user: null }, { status: 401 });
  }
  const cred = getCredentialById(userId);
  if (!cred) {
    return NextResponse.json({ authEnabled: true, user: null }, { status: 401 });
  }
  return NextResponse.json({ authEnabled: true, user: toPublicUser(cred) });
}
