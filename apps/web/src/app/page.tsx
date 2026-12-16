"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { StarterChips } from "@/components/StarterChips";
import { HomeStageShowcase } from "@/components/HomeStageShowcase";
import { startersForLang } from "@/lib/starters";
import { loadShellPrefs, type ShellPreferences } from "@/lib/shell-prefs";
import { shellCopy } from "@/lib/shell-copy";

export default function HomePage() {
  const router = useRouter();
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [composer, setComposer] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState<ShellPreferences>(() => loadShellPrefs());
  const t = shellCopy(prefs.lang);
  const starters = startersForLang(prefs.lang);

  useEffect(() => {
    const wantFocus = () => {
      try {
        return new URLSearchParams(window.location.search).get("new") === "1";
      } catch {
        return false;
      }
    };
    if (!wantFocus()) return;
    const focus = () => composerRef.current?.focus();
    focus();
    const raf = requestAnimationFrame(focus);
    const t1 = window.setTimeout(focus, 50);
    const t2 = window.setTimeout(focus, 200);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  async function startProject() {
    const text = composer.trim();
    if (!text || creating) return;
    setError("");
    setCreating(true);
    const ac = new AbortController();
    const timer = window.setTimeout(() => ac.abort(), 45_000);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        signal: ac.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error?.message || "建立專案失敗");
        setCreating(false);
        return;
      }
      const id = data.project?.id as string;
      const msgRes = await fetch(`/api/projects/${id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
        signal: ac.signal,
      });
      if (!msgRes.ok) {
        const msgData = await msgRes.json().catch(() => ({}));
        await fetch(`/api/projects/${id}`, { method: "DELETE" }).catch(() => {});
        setError(msgData.error?.message || "送出首則訊息失敗，請重試");
        setCreating(false);
        return;
      }
      router.push(`/projects/${id}`);
    } catch (e) {
      setError(e instanceof DOMException && e.name === "AbortError" ? "建立逾時，請重試" : "建立專案失敗");
      setCreating(false);
    } finally {
      window.clearTimeout(timer);
    }
  }

  return (
    <AppShell variant="home" onPrefsChange={setPrefs}>
      {creating ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-neutral-200 border-t-neutral-900" />
          <div>
            <strong className="block text-base text-neutral-900">{t.creating}</strong>
            <p className="mt-1 max-w-md truncate text-sm text-neutral-500">{composer.trim() || t.creatingHint}</p>
          </div>
          <div className="mt-2 w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="mb-2 h-2.5 w-3/4 animate-pulse rounded bg-neutral-100" />
            <div className="mb-2 h-2.5 w-full animate-pulse rounded bg-neutral-100" />
            <div className="h-2.5 w-1/2 animate-pulse rounded bg-neutral-100" />
          </div>
        </div>
      ) : (
        <div className="relay-home-stage min-h-0 flex-1">
          <HomeStageShowcase lang={prefs.lang} />
          <div className="relay-home-stage-core">
            <h1 className="relay-home-brand">Relay</h1>
            <p className="mx-auto mt-3 max-w-md text-center text-sm text-neutral-500">{t.homeTagline}</p>
            <div className="mt-6 w-full">
              <StarterChips
                starters={starters}
                selectedText={composer}
                onSelect={(fullText) => {
                  setComposer(fullText);
                  composerRef.current?.focus();
                }}
              />
              <div className="relay-home-composer mt-4 flex items-end gap-2 rounded-2xl border p-2 shadow-sm backdrop-blur-md">
                <textarea
                  ref={composerRef}
                  className="min-h-[52px] min-w-0 flex-1 resize-none bg-transparent p-2 text-sm outline-none"
                  placeholder={t.homePlaceholder}
                  value={composer}
                  onChange={(e) => setComposer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === "Enter" && !e.shiftKey) {
                      if (!prefs.enterToSend) return;
                      e.preventDefault();
                      void startProject();
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={!composer.trim()}
                  onClick={() => void startProject()}
                  className="grid h-9 w-9 place-items-center rounded-full bg-neutral-900 text-white disabled:opacity-40"
                >
                  ↑
                </button>
              </div>
              {error && <p className="mt-2 text-center text-xs font-medium text-red-600">{error}</p>}
              <p className="mt-2 text-center text-xs text-neutral-400">{t.enterHint}</p>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
