"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";

type Message = {
  id: string;
  role: string;
  body: string;
  activity_json?: string | null;
  created_at: string;
};

type Asset = { id: string; filename: string; media_type: string; source: string };
type FileEntry = { name: string; path: string; type: string };

export default function ProjectWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [project, setProject] = useState<{
    id: string;
    title: string;
    status: string;
    share_token: string;
  } | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [panel, setPanel] = useState<"preview" | "code" | "assets">("preview");
  const [device, setDevice] = useState<"web" | "mobile">("web");
  const [previewRev, setPreviewRev] = useState(0);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [scope, setScope] = useState<{ build: string[]; skip: string[]; title: string } | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetFilter, setAssetFilter] = useState("all");
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [filePath, setFilePath] = useState("frontend/src/store.ts");
  const [fileContent, setFileContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState("Draft");

  const load = useCallback(async () => {
    const res = await fetch(`/api/projects/${id}`);
    if (!res.ok) return;
    const data = await res.json();
    setProject(data.project);
    setMessages(data.messages || []);
    setAssets(data.assets || []);
    setStatusNote(data.project.status);
    if (data.project.status === "awaiting_confirm") setScopeOpen(true);
    else setScopeOpen(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const es = new EventSource(`/api/projects/${id}/events`);
    es.onmessage = (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        if (payload.event === "message" || payload.event === "run_status" || payload.event === "attempt") {
          load();
        }
        if (payload.event === "preview") setPreviewRev((n) => n + 1);
        if (payload.event === "run_status" && payload.data?.status === "awaiting_confirm") {
          setScopeOpen(true);
        }
        if (payload.event === "attempt" && payload.data?.type === "attempt_started" && payload.data?.attemptNo > 1) {
          setStatusNote(`Auto-retry #${payload.data.attemptNo}`);
        }
      } catch {
        /* ignore */
      }
    };
    return () => es.close();
  }, [id, load]);

  useEffect(() => {
    if (panel === "code") {
      fetch(`/api/projects/${id}/files?path=frontend/src`)
        .then((r) => r.json())
        .then((d) => setFiles(d.entries || []))
        .catch(() => setFiles([]));
      fetch(`/api/projects/${id}/files?file=${encodeURIComponent(filePath)}`)
        .then((r) => r.json())
        .then((d) => setFileContent(d.content || ""))
        .catch(() => setFileContent(""));
    }
    if (panel === "assets") {
      fetch(`/api/projects/${id}/assets?type=${assetFilter}`)
        .then((r) => r.json())
        .then((d) => setAssets(d.assets || []));
    }
  }, [panel, id, filePath, assetFilter, previewRev]);

  async function send() {
    const text = (composerRef.current?.value || "").trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error?.message || "Failed");
        return;
      }
      if (composerRef.current) composerRef.current.value = "";
      if (data.scope) setScope(data.scope);
      if (data.awaitingConfirm) setScopeOpen(true);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setScopeOpen(false);
    setStatusNote("running");
    await fetch(`/api/projects/${id}/confirm`, { method: "POST" });
    await load();
  }

  async function revise() {
    setScopeOpen(false);
    await fetch(`/api/projects/${id}/revise`, { method: "POST" });
    await load();
    composerRef.current?.focus();
  }

  async function saveFile() {
    const res = await fetch(`/api/projects/${id}/files`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: filePath, content: fileContent }),
    });
    const data = await res.json();
    if (data.previewRev) setPreviewRev(data.previewRev);
    setPanel("preview");
  }

  function share() {
    const url = `${window.location.origin}/api/share/${project?.share_token}`;
    navigator.clipboard?.writeText(url);
    alert(`Share link copied:\n${url}`);
  }

  const previewSrc = useMemo(
    () => `/api/projects/${id}/preview-html?r=${previewRev}`,
    [id, previewRev]
  );

  return (
    <div className="flex h-screen flex-col bg-neutral-100">
      <header className="flex h-13 items-center gap-3 border-b border-neutral-200 bg-white px-3">
        <button type="button" className="rounded-lg border border-neutral-200 px-2 py-1 text-sm" onClick={() => router.push("/")}>
          ←
        </button>
        <div className="grid h-7 w-7 place-items-center rounded-lg bg-neutral-900 text-xs font-bold text-white">R</div>
        <div className="text-sm font-semibold">Relay</div>
        <div className="max-w-[200px] truncate text-sm font-medium text-neutral-700">{project?.title || "…"}</div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            statusNote === "ready"
              ? "bg-green-50 text-green-700"
              : statusNote === "failed" || statusNote === "cancelled"
                ? "bg-red-50 text-red-700"
                : statusNote === "awaiting_confirm"
                  ? "bg-amber-50 text-amber-700"
                  : "bg-neutral-100 text-neutral-600"
          }`}
        >
          {statusNote}
        </span>
        <div className="flex-1" />
        <button type="button" onClick={share} className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm font-semibold">
          Share
        </button>
        {(project?.status === "running" || project?.status === "awaiting_confirm") && (
          <button
            type="button"
            className="rounded-lg border border-neutral-200 px-3 py-1.5 text-sm font-semibold text-neutral-700"
            onClick={() => fetch(`/api/projects/${id}/cancel`, { method: "POST" }).then(load)}
          >
            Cancel
          </button>
        )}
        {(project?.status === "failed" || project?.status === "cancelled") && (
          <button
            type="button"
            className="rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white"
            onClick={() => fetch(`/api/projects/${id}/retry`, { method: "POST" }).then(load)}
          >
            Retry
          </button>
        )}
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[360px_1fr]">
        <aside className="flex min-h-0 flex-col border-r border-neutral-200 bg-neutral-50">
          <div className="min-h-0 flex-1 space-y-4 overflow-auto p-3">
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} />
            ))}
          </div>
          <div className="flex flex-wrap gap-2 px-3 pb-2">
            {["加上到期日與提醒", "匯出 JSON 備份", "優化 Mobile 預覽排版"].map((c) => (
              <button
                key={c}
                type="button"
                className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-700"
                onClick={() => {
                  if (composerRef.current) {
                    composerRef.current.value = c;
                    composerRef.current.focus();
                  }
                }}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="p-3">
            <div className="flex items-end gap-2 rounded-2xl border border-neutral-200 bg-white p-2 shadow-sm">
              <textarea
                ref={composerRef}
                className="min-h-[44px] flex-1 resize-none bg-transparent p-2 text-sm outline-none"
                placeholder="Ask the team to bring your idea to life"
                defaultValue=""
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button
                type="button"
                disabled={busy}
                onClick={send}
                className="grid h-9 w-9 place-items-center rounded-full bg-neutral-900 text-white disabled:opacity-40"
              >
                ↑
              </button>
            </div>
          </div>
        </aside>

        <section className="flex min-h-0 flex-col">
          <div className="flex items-center gap-1 border-b border-neutral-200 bg-white px-2">
            {(
              [
                ["preview", "Preview"],
                ["code", "Code"],
                ["assets", "Assets"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPanel(key)}
                className={`rounded-lg px-3 py-2 text-sm font-medium ${panel === key ? "bg-neutral-100 text-neutral-900" : "text-neutral-500"}`}
              >
                {label}
              </button>
            ))}
            <div className="flex-1" />
            {panel === "preview" && (
              <div className="flex items-center gap-2 py-2">
                <div className="overflow-hidden rounded-full border border-neutral-200">
                  <button type="button" className={`px-3 py-1 text-xs font-semibold ${device === "web" ? "bg-neutral-900 text-white" : ""}`} onClick={() => setDevice("web")}>
                    Web
                  </button>
                  <button type="button" className={`px-3 py-1 text-xs font-semibold ${device === "mobile" ? "bg-neutral-900 text-white" : ""}`} onClick={() => setDevice("mobile")}>
                    Mobile
                  </button>
                </div>
                <button type="button" className="rounded-lg border border-neutral-200 px-2 py-1 text-xs" onClick={() => setPreviewRev((n) => n + 1)}>
                  Reload
                </button>
              </div>
            )}
            {panel === "code" && (
              <button type="button" className="my-2 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white" onClick={saveFile}>
                Save
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 p-3">
            {panel === "preview" && (
              <div className={`mx-auto h-full overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm ${device === "mobile" ? "max-w-[390px]" : "w-full"}`}>
                <iframe title="preview" src={previewSrc} className="h-full w-full border-0" />
              </div>
            )}
            {panel === "code" && (
              <div className="grid h-full grid-cols-[220px_1fr] overflow-hidden rounded-2xl border border-neutral-200 bg-white">
                <div className="overflow-auto border-r border-neutral-200 bg-neutral-50 p-2 text-sm">
                  {files.map((f) => (
                    <button
                      key={f.path}
                      type="button"
                      className={`block w-full rounded-md px-2 py-1.5 text-left ${filePath.endsWith(f.name) ? "bg-neutral-200" : "hover:bg-neutral-100"}`}
                      onClick={() => {
                        if (f.type === "file") setFilePath(f.path.startsWith("frontend") ? f.path : `frontend/src/${f.name}`);
                      }}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
                <div className="flex min-h-0 flex-col">
                  <div className="border-b border-neutral-200 px-3 py-2 font-mono text-xs text-neutral-500">{filePath}</div>
                  <textarea
                    className="min-h-0 flex-1 resize-none p-3 font-mono text-xs outline-none"
                    value={fileContent}
                    onChange={(e) => setFileContent(e.target.value)}
                  />
                </div>
              </div>
            )}
            {panel === "assets" && (
              <div className="h-full overflow-auto rounded-2xl border border-neutral-200 bg-white p-3">
                <div className="mb-3 flex gap-2">
                  {["all", "image", "video", "audio"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setAssetFilter(t)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${assetFilter === t ? "bg-neutral-100" : "text-neutral-500"}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  {assets.map((a) => (
                    <article key={a.id} className="overflow-hidden rounded-xl border border-neutral-200">
                      <div className="grid aspect-video place-items-center bg-neutral-100 text-xs font-bold uppercase text-neutral-500">
                        {a.media_type}
                      </div>
                      <div className="p-3">
                        <p className="text-sm font-semibold break-all">{a.filename}</p>
                        <p className="text-xs text-neutral-500">{a.source}</p>
                      </div>
                    </article>
                  ))}
                  {!assets.length && <p className="col-span-full py-10 text-center text-sm text-neutral-500">No assets in this filter yet.</p>}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {scopeOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/35 p-5">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-xl font-semibold">Confirm scope</h2>
            <p className="mt-2 text-sm text-neutral-500">唯一人工門檻。確認後 Alex（Cursor）會自動實現。</p>
            <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-sm leading-relaxed">
              <strong>Build</strong>
              <ul className="mt-1 list-disc pl-5">
                {(scope?.build || ["核心互動", "持久化", "乾淨 UI"]).map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <strong className="mt-3 block">Skip</strong>
              <ul className="mt-1 list-disc pl-5">
                {(scope?.skip || ["登入", "即時協作"]).map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="rounded-lg border border-neutral-200 px-3 py-2 text-sm" onClick={revise}>
                Revise
              </button>
              <button type="button" className="rounded-lg bg-neutral-900 px-3 py-2 text-sm font-semibold text-white" onClick={confirm}>
                Confirm & build
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MessageBubble({ message }: { message: Message }) {
  if (message.role === "user") {
    return (
      <div className="ml-auto max-w-[90%] rounded-2xl rounded-br-md bg-neutral-900 px-3.5 py-2.5 text-sm leading-relaxed text-white">
        {message.body}
      </div>
    );
  }
  let activity: { steps?: { text: string; action?: { label: string; more?: number } }[]; processed?: number; version?: string } | null =
    null;
  try {
    activity = message.activity_json ? JSON.parse(message.activity_json) : null;
  } catch {
    activity = null;
  }
  const name = message.role === "mike" ? "Mike" : message.role === "alex" ? "Alex" : "System";
  const role = message.role === "mike" ? "Team Leader" : message.role === "alex" ? "Engineer" : "Relay";
  const color = message.role === "mike" ? "bg-indigo-500" : message.role === "alex" ? "bg-sky-500" : "bg-neutral-500";

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs text-neutral-500">
        <span className={`grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold text-white ${color}`}>
          {name[0]}
        </span>
        <strong className="text-neutral-900">{name}</strong>
        <span>| {role}</span>
      </div>
      <p className="text-sm leading-relaxed text-neutral-700">{message.body}</p>
      {activity?.steps && (
        <details open className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
          <summary className="cursor-pointer list-none px-3 py-2.5 text-sm font-semibold">
            Processed {activity.processed || activity.steps.length} steps
          </summary>
          <div className="space-y-3 border-t border-neutral-100 px-3 py-3">
            {activity.steps.map((s, i) => (
              <div key={i} className="relative border-l border-dashed border-neutral-300 pl-3">
                <p className="text-sm text-neutral-700">{s.text}</p>
                {s.action && (
                  <div className="mt-2 flex items-center gap-2 rounded-lg border border-neutral-200 px-2.5 py-2 text-xs font-medium">
                    <span className="grid h-6 w-6 place-items-center rounded-md bg-neutral-100">⌘</span>
                    <span className="flex-1">{s.action.label}</span>
                    {s.action.more ? <span className="text-neutral-400">Show {s.action.more} more</span> : null}
                  </div>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
      {activity?.version && (
        <span className="inline-flex rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-semibold text-neutral-600">
          {activity.version}
        </span>
      )}
    </div>
  );
}
