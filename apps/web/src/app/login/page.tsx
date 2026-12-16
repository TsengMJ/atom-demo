"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"invite" | "password">("invite");
  const [inviteCode, setInviteCode] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [authEnabled, setAuthEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        setAuthEnabled(Boolean(data.authEnabled));
        if (data.authEnabled && data.user) router.replace("/");
        if (!data.authEnabled) router.replace("/");
      })
      .catch(() => setAuthEnabled(true));
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const body =
        mode === "invite"
          ? { inviteCode }
          : { username, password };
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error?.message || "Login failed");
        return;
      }
      router.replace("/");
    } catch {
      setError("無法連線，請重試");
    } finally {
      setBusy(false);
    }
  }

  if (authEnabled === null) {
    return <div className="grid min-h-screen place-items-center text-sm text-neutral-500">Loading…</div>;
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[radial-gradient(ellipse_at_top,_#fafafa_0%,_#f5f5f5_55%,_#eeeeee_100%)] px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-neutral-900 text-xs font-bold text-white">R</div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Relay</h1>
            <p className="text-xs text-neutral-500">邀請碼或帳密入場</p>
          </div>
        </div>

        <div className="mb-4 flex gap-1 rounded-full border border-neutral-200 p-1">
          <button type="button" className={`flex-1 rounded-full py-1.5 text-xs font-semibold ${mode === "invite" ? "bg-neutral-900 text-white" : "text-neutral-500"}`} onClick={() => setMode("invite")}>
            邀請碼
          </button>
          <button type="button" className={`flex-1 rounded-full py-1.5 text-xs font-semibold ${mode === "password" ? "bg-neutral-900 text-white" : "text-neutral-500"}`} onClick={() => setMode("password")}>
            帳號密碼
          </button>
        </div>

        {mode === "invite" ? (
          <label className="mb-3 block">
            <span className="mb-1 block text-xs font-semibold text-neutral-500">Invite code</span>
            <input
              className="w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-sm outline-none focus:border-neutral-400"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              autoComplete="one-time-code"
              required
            />
          </label>
        ) : (
          <>
            <label className="mb-3 block">
              <span className="mb-1 block text-xs font-semibold text-neutral-500">Username</span>
              <input
                className="w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-sm outline-none focus:border-neutral-400"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </label>
            <label className="mb-3 block">
              <span className="mb-1 block text-xs font-semibold text-neutral-500">Password</span>
              <input
                type="password"
                className="w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-sm outline-none focus:border-neutral-400"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
          </>
        )}

        {error && <p className="mb-3 text-xs font-medium text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-neutral-900 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy ? "Signing in…" : "Enter Relay"}
        </button>
      </form>
    </main>
  );
}
