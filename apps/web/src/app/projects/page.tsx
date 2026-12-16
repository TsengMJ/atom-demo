"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { plainStatus } from "@/lib/status-copy";
import { loadShellPrefs, type ShellPreferences } from "@/lib/shell-prefs";
import { shellCopy } from "@/lib/shell-copy";

type Project = {
  id: string;
  title: string;
  status: string;
  updated_at: string;
};

export default function AllProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState<ShellPreferences>(() => loadShellPrefs());
  const t = shellCopy(prefs.lang);

  useEffect(() => {
    fetch("/api/projects")
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        const data = await res.json();
        setProjects(data.projects || []);
      })
      .finally(() => setLoading(false));
  }, [router]);

  return (
    <AppShell variant="list" onPrefsChange={setPrefs}>
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-8">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{t.allProjectsTitle}</h1>
            <p className="mt-1 text-sm text-neutral-500">{t.allProjectsHint}</p>
          </div>
          <button
            type="button"
            className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-semibold text-white"
            onClick={() => router.push("/?new=1")}
          >
            {t.newProject}
          </button>
        </div>
        {loading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl border border-neutral-200 bg-neutral-100" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => {
              const plain = plainStatus(p.status, prefs.lang);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => router.push(`/projects/${p.id}`)}
                  className="relay-card rounded-2xl border border-neutral-200 bg-white p-4 text-left shadow-sm hover:border-neutral-300"
                >
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      plain.tone === "ready"
                        ? "bg-green-50 text-green-700"
                        : plain.tone === "awaiting"
                          ? "bg-amber-50 text-amber-700"
                          : plain.tone === "failed" || plain.tone === "cancelled"
                            ? "bg-red-50 text-red-700"
                            : plain.tone === "running"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-neutral-100 text-neutral-500"
                    }`}
                  >
                    {plain.label}
                  </span>
                  <h3 className="mt-3 text-base font-semibold text-neutral-900">{p.title || "Untitled"}</h3>
                  <p className="mt-1 text-xs text-neutral-500">{new Date(p.updated_at).toLocaleString()}</p>
                </button>
              );
            })}
            {!projects.length && (
              <p className="col-span-full py-10 text-center text-sm text-neutral-500">{t.noProjects}</p>
            )}
          </div>
        )}
      </main>
    </AppShell>
  );
}
