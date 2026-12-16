"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Project = {
  id: string;
  title: string;
  status: string;
  updated_at: string;
};

export default function DashboardPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    const res = await fetch("/api/projects");
    const data = await res.json();
    setProjects(data.projects || []);
    setLoading(false);
  }

  useEffect(() => {
    refresh();
  }, []);

  async function createProject() {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    router.push(`/projects/${data.project.id}`);
  }

  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <div className="mb-8 flex items-end justify-between gap-4">
        <div>
          <div className="mb-3 flex items-center gap-2">
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-neutral-900 text-xs font-bold text-white">
              R
            </div>
            <span className="text-sm font-semibold tracking-tight">Relay</span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-2 text-sm text-neutral-500">
            New project → workspace; first message = idea. No invite gate.
          </p>
        </div>
        <button
          type="button"
          onClick={createProject}
          className="rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800"
        >
          New project
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-neutral-500">Loading…</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => router.push(`/projects/${p.id}`)}
              className="rounded-2xl border border-neutral-200 bg-white p-4 text-left shadow-sm hover:border-neutral-300"
            >
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  p.status === "ready"
                    ? "bg-green-50 text-green-700"
                    : p.status === "awaiting_confirm"
                      ? "bg-amber-50 text-amber-700"
                      : p.status === "failed"
                        ? "bg-red-50 text-red-700"
                        : "bg-neutral-100 text-neutral-500"
                }`}
              >
                {p.status}
              </span>
              <h3 className="mt-3 text-base font-semibold">{p.title || "Untitled"}</h3>
              <p className="mt-1 text-xs text-neutral-500">{new Date(p.updated_at).toLocaleString()}</p>
            </button>
          ))}
          <button
            type="button"
            onClick={createProject}
            className="grid min-h-[120px] place-items-center rounded-2xl border border-dashed border-neutral-300 text-sm font-semibold text-neutral-500 hover:bg-neutral-50"
          >
            ＋ Start with one sentence
          </button>
        </div>
      )}
    </main>
  );
}
