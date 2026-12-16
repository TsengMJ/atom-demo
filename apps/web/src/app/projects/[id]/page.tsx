"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { startersForLang } from "@/lib/starters";
import { StarterChips } from "@/components/StarterChips";
import { EmptyHeroArt } from "@/components/EmptyHeroArt";
import { FormattedMessage } from "@/components/FormattedMessage";
import { FileTree } from "@/components/FileTree";
import { AppShell } from "@/components/AppShell";
import { SuggestChips, chipsForStatus } from "@/components/SuggestChips";
import { plainStatus } from "@/lib/status-copy";
import { shellCopy } from "@/lib/shell-copy";
import {
  getPanelForProject,
  loadShellPrefs,
  saveShellPrefs,
  setPanelForProject,
  type PanelKey,
} from "@/lib/shell-prefs";

type Message = {
  id: string;
  role: string;
  body: string;
  activity_json?: string | null;
  created_at: string;
};

type Asset = { id: string; filename: string; media_type: string; source: string; mock?: boolean };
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
  const [composer, setComposer] = useState("");
  const [panel, setPanel] = useState<PanelKey>("preview");
  const [toast, setToast] = useState<{ title: string; link?: string } | null>(null);
  const [shellPrefs, setShellPrefs] = useState(() => loadShellPrefs());
  const prevStatusRef = useRef<string>("");
  const [device, setDevice] = useState<"web" | "mobile">("web");
  const [previewRev, setPreviewRev] = useState(0);
  /** Bumps Code/Assets file tree refresh (independent of preview). */
  const [filesRev, setFilesRev] = useState(0);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetFilter, setAssetFilter] = useState("all");
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [filePath, setFilePath] = useState("");
  const [fileContent, setFileContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState("draft");
  const [pendingConfirmId, setPendingConfirmId] = useState<string | null>(null);
  const [hasAppDist, setHasAppDist] = useState(false);
  const [hasProductCode, setHasProductCode] = useState(false);
  const [chatWidth, setChatWidth] = useState(360);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const splitRef = useRef<HTMLDivElement>(null);
  const chatWidthRef = useRef(360);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement>(null);
  const previewBlobRef = useRef<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const titleInputRef = useRef<HTMLInputElement>(null);
  const cancelTitleEditRef = useRef(false);
  /** Avoid empty-state flash before first project fetch settles. */
  const [bootstrapped, setBootstrapped] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [accessGate, setAccessGate] = useState<"checking" | "ok" | "login">("checking");
  const loadSeqRef = useRef(0);

  const emptyChat = useMemo(
    () =>
      bootstrapped &&
      !messages.some((m) => m.role === "user") &&
      !["awaiting_confirm", "running", "ready", "failed", "verifying", "cancelled"].includes(
        project?.status || statusNote
      ),
    [bootstrapped, messages, project?.status, statusNote]
  );

  /**
   * Scope confirm is available only from the *latest* clarify turn.
   * Using messages.some() wrongly kept the CTA while a new Retry clarify was still live
   * (old questions messages from the previous run still matched).
   */
  const clarifyReady = useMemo(() => {
    if (project?.status !== "awaiting_confirm") return false;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role !== "mike") continue;
      try {
        const a = m.activity_json ? JSON.parse(m.activity_json) : null;
        if (a?.type !== "clarify") continue;
        if (a.live || a.stage === "agent_running") return false;
        return a.stage === "questions" || a.ack === true || a.stage === "fallback";
      } catch {
        continue;
      }
    }
    return false;
  }, [project?.status, messages]);

  const clarifyPending = project?.status === "awaiting_confirm" && !clarifyReady;

  useEffect(() => {
    try {
      const prefs = loadShellPrefs();
      setShellPrefs(prefs);
      setChatWidth(prefs.chatWidth);
      chatWidthRef.current = prefs.chatWidth;
      if (id) setPanel(getPanelForProject(prefs, id));
    } catch {
      /* ignore */
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    const prev = prevStatusRef.current;
    prevStatusRef.current = statusNote;
    // Skip navigation bootstrap ("" / draft → ready). Only auto-switch when a live build finishes.
    if (!prev || prev === "draft") return;
    if (shellPrefs.autoPreview && prev !== "ready" && statusNote === "ready" && panel !== "preview") {
      selectPanel("preview");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusNote, id]);

  function selectPanel(next: PanelKey) {
    setPanel(next);
    if (!id) return;
    const prefs = setPanelForProject(loadShellPrefs(), id, next);
    saveShellPrefs(prefs);
    setShellPrefs(prefs);
  }

  function showToast(title: string, link?: string) {
    setToast({ title, link });
    window.setTimeout(() => setToast(null), 2800);
  }

  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: PointerEvent) => {
      const root = splitRef.current;
      if (!root) return;
      const rect = root.getBoundingClientRect();
      const next = Math.round(e.clientX - rect.left);
      const min = 240;
      const max = Math.min(720, Math.floor(rect.width * 0.7));
      const clamped = Math.max(min, Math.min(max, next));
      chatWidthRef.current = clamped;
      setChatWidth(clamped);
    };
    const onUp = () => {
      setDraggingSplit(false);
      try {
        localStorage.setItem("relay.split.chatWidth", String(chatWidthRef.current));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [draggingSplit]);

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    const res = await fetch(`/api/projects/${id}`);
    if (seq !== loadSeqRef.current) return;
    if (res.status === 401) {
      setAccessGate("login");
      router.replace("/login");
      return;
    }
    if (res.status === 403 || res.status === 404) {
      const me = await fetch("/api/auth/me");
      const meData = await me.json().catch(() => ({}));
      if (seq !== loadSeqRef.current) return;
      if (meData.authEnabled && me.status === 401) {
        setAccessGate("login");
        router.replace("/login");
        return;
      }
      setAccessGate("ok");
      setLoadError(res.status === 404 ? "專案不存在" : "沒有權限查看此專案");
      setBootstrapped(true);
      window.setTimeout(() => router.replace("/"), 1600);
      return;
    }
    if (!res.ok) {
      setAccessGate("ok");
      setLoadError("載入專案失敗，請稍後重試");
      setBootstrapped(true);
      return;
    }
    const data = await res.json();
    if (seq !== loadSeqRef.current) return;
    setAccessGate("ok");
    setLoadError(null);
    setProject(data.project);
    setMessages(data.messages || []);
    setAssets(data.assets || []);
    setStatusNote(data.project.status);
    setHasAppDist(Boolean(data.ui?.hasFrontendDist));
    setHasProductCode(Boolean(data.ui?.hasWorkspaceProduct));
    // Restore ambiguous intent CTA only while still drafting (not during scope clarify)
    const msgs: Message[] = data.messages || [];
    if (["awaiting_confirm", "running", "ready", "verifying"].includes(data.project.status)) {
      setPendingConfirmId(null);
    } else {
      const pending = [...msgs].reverse().find((m) => {
        if (m.role !== "user") return false;
        try {
          const a = m.activity_json ? JSON.parse(m.activity_json) : null;
          return a?.type === "intent" && a?.result === "ambiguous";
        } catch {
          return false;
        }
      });
      setPendingConfirmId(pending?.id || null);
    }
    setBootstrapped(true);
  }, [id, router]);

  useEffect(() => {
    setBootstrapped(false);
    setAccessGate("checking");
    setLoadError(null);
    setProject(null);
    setMessages([]);
    setPendingConfirmId(null);
    setStatusNote("draft");
    setComposer("");
    setFilePath("");
    setFileContent("");
    setFiles([]);
    setBusy(false);
    setPreviewSrc(null);
    setPreviewRev(0);
    setFilesRev(0);
    prevStatusRef.current = "";
    void load();
  }, [load]);

  useEffect(() => {
    const es = new EventSource(`/api/projects/${id}/events`);
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleReload = () => {
      if (reloadTimer) return;
      reloadTimer = setTimeout(() => {
        reloadTimer = null;
        load();
      }, 200);
    };
    es.onmessage = (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        const data = payload.data || {};
        // Immediate patch so final reply isn't lost behind debounced reload
        if (payload.event === "message" && data.id && (data.updated || data.body != null || data.activity_json != null)) {
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.id === data.id);
            if (idx < 0) {
              scheduleReload();
              return prev;
            }
            const next = [...prev];
            const cur = next[idx]!;
            next[idx] = {
              ...cur,
              body: typeof data.body === "string" ? data.body : cur.body,
              activity_json:
                typeof data.activity_json === "string" || data.activity_json === null
                  ? data.activity_json
                  : data.activity !== undefined
                    ? JSON.stringify(data.activity)
                    : cur.activity_json,
            };
            return next;
          });
        }
        // message/activity: live Cursor stream updates (clarify + implement)
        if (
          payload.event === "message" ||
          payload.event === "run_status" ||
          payload.event === "attempt" ||
          payload.event === "activity"
        ) {
          scheduleReload();
        }
        if (payload.event === "preview") {
          // Debounce hard reload — live builds can publish bursts; remounting iframe each time feels like endless refresh.
          const w = window as Window & { __relayPreviewReloadTimer?: number };
          if (w.__relayPreviewReloadTimer) window.clearTimeout(w.__relayPreviewReloadTimer);
          w.__relayPreviewReloadTimer = window.setTimeout(() => {
            setPreviewRev((n) => n + 1);
            setFilesRev((n) => n + 1);
          }, 3500);
        }
        if (payload.event === "run_status") setFilesRev((n) => n + 1);
        if (payload.event === "attempt" && data?.type === "attempt_started" && data?.attemptNo > 1) {
          setStatusNote(`Auto-retry #${data.attemptNo}`);
        }
      } catch {
        /* ignore */
      }
    };
    return () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      es.close();
    };
  }, [id, load]);

  // While Mike is still clarifying, poll so a missed SSE frame can't leave the UI stuck on steps-only
  useEffect(() => {
    if (!bootstrapped || !clarifyPending) return;
    const t = setInterval(() => {
      void load();
    }, 1500);
    return () => clearInterval(t);
  }, [bootstrapped, clarifyPending, load]);

  // While implementing: poll messages (SSE can miss the live steps bubble) + refresh Code tree.
  // Preview remounts only on SSE `preview` events — do NOT bump previewRev on a timer.
  useEffect(() => {
    const running =
      project?.status === "running" ||
      project?.status === "verifying" ||
      project?.status === "queued" ||
      String(statusNote).toLowerCase().startsWith("auto-retry");
    if (!bootstrapped || !running) return;
    void load();
    const t = setInterval(() => {
      void load();
      if (panel === "code") setFilesRev((n) => n + 1);
    }, 2000);
    return () => clearInterval(t);
  }, [bootstrapped, project?.status, statusNote, panel, load]);

  useEffect(() => {
    const seq = loadSeqRef.current;
    if (panel === "code") {
      fetch(`/api/projects/${id}/files?tree=1`)
        .then((r) => r.json())
        .then((d) => {
          if (seq !== loadSeqRef.current) return;
          const entries = (d.entries || []).filter((e: FileEntry) => e.type === "file");
          setFiles(entries);
          const nextPath =
            filePath && entries.some((e: FileEntry) => e.path === filePath)
              ? filePath
              : String(d.preferred || entries[0]?.path || "");
          if (nextPath && nextPath !== filePath) setFilePath(nextPath);
        })
        .catch(() => {
          if (seq === loadSeqRef.current) setFiles([]);
        });
    }
    if (panel === "assets") {
      fetch(`/api/projects/${id}/assets?type=${assetFilter}`)
        .then((r) => r.json())
        .then((d) => {
          if (seq !== loadSeqRef.current) return;
          setAssets(d.assets || []);
        });
    }
  }, [panel, id, assetFilter, previewRev, filesRev]);

  useEffect(() => {
    if (panel !== "code" || !filePath) return;
    const seq = loadSeqRef.current;
    fetch(`/api/projects/${id}/files?file=${encodeURIComponent(filePath)}`)
      .then((r) => r.json())
      .then((d) => {
        if (seq !== loadSeqRef.current) return;
        setFileContent(d.content || "");
      })
      .catch(() => {
        if (seq === loadSeqRef.current) setFileContent("");
      });
  }, [panel, id, filePath, previewRev]);

  // Preview: prefer Vite dist via /app; legacy HTML shell via opaque blob (2B).
  // Show existing dist even during awaiting_confirm / draft — don't blank a half-built app.
  // Do NOT depend on statusNote/hasAppDist here — SSE load() refreshes those constantly and
  // would re-resolve src / remount the iframe (looks like endless reload).
  useEffect(() => {
    let cancelled = false;
    const blockEmptyShell = (statusNote === "draft" || statusNote === "awaiting_confirm") && !hasAppDist;
    const revokeBlob = () => {
      if (previewBlobRef.current) {
        URL.revokeObjectURL(previewBlobRef.current);
        previewBlobRef.current = null;
      }
    };
    if (panel !== "preview") {
      return;
    }
    if (blockEmptyShell) {
      revokeBlob();
      setPreviewSrc(null);
      return;
    }
    (async () => {
      try {
        // Prefer index.html — `/app/` 308-redirects to `/app` and breaks Vite relative assets.
        // Always pass share_token so iframe subresources auth without relying on cookies.
        const shareQ = project?.share_token
          ? `&share=${encodeURIComponent(project.share_token)}`
          : "";
        const appUrl = `/api/projects/${id}/app/index.html?r=${previewRev}${shareQ}`;
        const appProbe = await fetch(appUrl, { method: "GET", credentials: "same-origin" });
        if (cancelled) return;
        if (appProbe.ok) {
          revokeBlob();
          setHasAppDist((prev) => (prev ? prev : true));
          setPreviewSrc((prev) => (prev === appUrl ? prev : appUrl));
          return;
        }

        const res = await fetch(`/api/projects/${id}/preview-html?r=${previewRev}`, {
          credentials: "same-origin",
        });
        const ct = res.headers.get("content-type") || "";
        if (ct.includes("application/json")) {
          const meta = (await res.json()) as { mode?: string; path?: string };
          if (cancelled) return;
          if (meta.mode === "app" && meta.path) {
            revokeBlob();
            const path = meta.path.endsWith("/") ? `${meta.path}index.html` : meta.path;
            const next = `${path}?r=${previewRev}${shareQ}`;
            setPreviewSrc((prev) => (prev === next ? prev : next));
          } else {
            setPreviewSrc(null);
          }
          return;
        }
        const html = await res.text();
        if (cancelled) return;
        const withBase = /<base\s/i.test(html)
          ? html
          : html.replace(/<head([^>]*)>/i, `<head$1><base href="${window.location.origin}/">`);
        const blob = new Blob([withBase], { type: "text/html" });
        const createdUrl = URL.createObjectURL(blob);
        revokeBlob();
        previewBlobRef.current = createdUrl;
        setPreviewSrc(createdUrl);
      } catch {
        if (!cancelled) {
          revokeBlob();
          setPreviewSrc(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, previewRev, panel, project?.share_token, statusNote, hasAppDist]);

  // Parent proxies preview API calls (opaque iframe cannot use cookies/same-origin fetch)
  useEffect(() => {
    const onMsg = async (ev: MessageEvent) => {
      const d = ev.data;
      if (!d || d.type !== "relay-preview-request") return;
      if (d.projectId !== id) return;
      if (previewIframeRef.current && ev.source !== previewIframeRef.current.contentWindow) return;
      try {
        const res = await fetch(String(d.path), {
          method: d.method || "GET",
          credentials: "same-origin",
          headers: d.body != null ? { "Content-Type": "application/json" } : undefined,
          body: d.body != null ? JSON.stringify(d.body) : undefined,
        });
        const body = await res.json().catch(() => null);
        (ev.source as WindowProxy | null)?.postMessage(
          { type: "relay-preview-result", id: d.id, ok: res.ok, body, error: res.ok ? null : "fail" },
          "*"
        );
      } catch (e) {
        (ev.source as WindowProxy | null)?.postMessage(
          { type: "relay-preview-result", id: d.id, ok: false, error: e instanceof Error ? e.message : String(e) },
          "*"
        );
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [id]);

  async function send() {
    const text = composer.trim();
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
      setComposer("");
      // Soft-steer: follow-ups while a Cursor turn is running — no alert, just refresh timeline
      if (data.needsIntentConfirm && data.messageId) setPendingConfirmId(data.messageId);
      else if (!data.classifying && !data.steered) setPendingConfirmId(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function confirmIntent(yes: boolean) {
    if (!pendingConfirmId || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${id}/intent/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: pendingConfirmId, confirm: yes }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error?.message || "Failed");
        return;
      }
      setPendingConfirmId(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function saveFile() {
    const res = await fetch(`/api/projects/${id}/files`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: filePath, content: fileContent }),
    });
    const data = await res.json();
    if (data.previewRev) setPreviewRev(data.previewRev);
    selectPanel("preview");
  }

  function share() {
    const url = `${window.location.origin}/api/share/${project?.share_token}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    showToast("連結已複製", url);
  }

  function beginEditTitle() {
    if (!project) return;
    setTitleDraft(project.title || "");
    setEditingTitle(true);
    requestAnimationFrame(() => {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    });
  }

  async function commitTitle() {
    if (!project) return;
    if (cancelTitleEditRef.current) {
      cancelTitleEditRef.current = false;
      setEditingTitle(false);
      setTitleDraft(project.title || "");
      return;
    }
    const next = titleDraft.trim().replace(/\s+/g, " ");
    setEditingTitle(false);
    if (!next || next === project.title) {
      setTitleDraft(project.title || "");
      return;
    }
    const previous = project.title;
    setProject((p) => (p ? { ...p, title: next } : p));
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProject((p) => (p ? { ...p, title: previous } : p));
        alert(data.error?.message || "Failed to rename");
        return;
      }
      if (data.project?.title) {
        setProject((p) => (p ? { ...p, title: data.project.title } : p));
      }
    } catch {
      setProject((p) => (p ? { ...p, title: previous } : p));
      alert("Failed to rename");
    }
  }

  const statusPlain = plainStatus(statusNote, shellPrefs.lang);
  const t = shellCopy(shellPrefs.lang);
  const starters = startersForLang(shellPrefs.lang);

  if (accessGate === "checking" || accessGate === "login") {
    return (
      <div className="grid min-h-screen place-items-center bg-neutral-100 text-sm text-neutral-500">
        Loading…
      </div>
    );
  }

  return (
    <AppShell variant="workspace" activeProjectId={id} onPrefsChange={setShellPrefs}>
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-neutral-100">
      <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b border-neutral-200 bg-white px-3 py-2 sm:gap-3">
        <button type="button" className="shrink-0 rounded-lg border border-neutral-200 px-2 py-1 text-sm" onClick={() => router.push("/")} title="Home">
          ←
        </button>
        {editingTitle ? (
          <input
            ref={titleInputRef}
            value={titleDraft}
            maxLength={80}
            aria-label="Project title"
            className="min-w-0 max-w-[min(40vw,280px)] rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm font-medium text-neutral-900 outline-none ring-neutral-400 focus:ring-2 sm:max-w-[320px]"
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => void commitTitle()}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                cancelTitleEditRef.current = true;
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
        ) : (
          <button
            type="button"
            title={t.rename}
            onClick={beginEditTitle}
            className="min-w-0 max-w-[min(40vw,280px)] truncate rounded-md px-1.5 py-0.5 text-left text-sm font-medium text-neutral-700 hover:bg-neutral-100 sm:max-w-[320px]"
          >
            {project?.title || "…"}
          </button>
        )}
        <div className="min-w-0 flex-1 basis-[12rem] sm:basis-auto">
          <span
            title={statusNote}
            className={`inline-flex max-w-full whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
              statusPlain.tone === "ready"
                ? "bg-green-50 text-green-700"
                : statusPlain.tone === "failed" || statusPlain.tone === "cancelled"
                  ? "bg-red-50 text-red-700"
                  : statusPlain.tone === "awaiting"
                    ? "bg-amber-50 text-amber-700"
                    : statusPlain.tone === "running"
                      ? "bg-blue-50 text-blue-700"
                      : "bg-neutral-100 text-neutral-600"
            }`}
          >
            {statusPlain.label}
          </span>
          {statusPlain.next && (
            <p className="mt-0.5 line-clamp-2 max-w-full text-[11px] text-neutral-500 sm:line-clamp-1 sm:max-w-[min(42vw,420px)]" title={statusPlain.next}>
              <strong className="font-semibold text-neutral-700">{t.nextStep}</strong> · {statusPlain.next}
            </p>
          )}
        </div>
        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
        <button type="button" onClick={share} className="whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm font-semibold">
          {t.share}
        </button>
        <button
          type="button"
          className="whitespace-nowrap rounded-lg border border-neutral-200 px-3 py-1.5 text-sm font-semibold text-neutral-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          onClick={async () => {
            if (!confirm(shellPrefs.lang === "en"
              ? `Delete “${project?.title || "Untitled"}”? This cannot be undone.`
              : `刪除「${project?.title || "未命名"}」？此操作無法復原。`)) return;
            const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              alert(data.error?.message || "Delete failed");
              return;
            }
            router.push("/");
          }}
        >
          {t.delete}
        </button>
        {(project?.status === "running" ||
          project?.status === "verifying" ||
          project?.status === "awaiting_confirm" ||
          String(statusNote).toLowerCase().startsWith("auto-retry")) && (
          <button
            type="button"
            disabled={busy}
            className="rounded-lg border border-neutral-200 px-3 py-1.5 text-sm font-semibold text-neutral-700 disabled:opacity-40"
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              try {
                const res = await fetch(`/api/projects/${id}/cancel`, { method: "POST" });
                if (!res.ok) {
                  const data = await res.json().catch(() => ({}));
                  showToast(data.error?.message || "Cancel failed");
                }
                await load();
              } finally {
                setBusy(false);
              }
            }}
          >
            {t.cancel}
          </button>
        )}
        {(project?.status === "failed" || project?.status === "cancelled") && (
          <button
            type="button"
            disabled={busy}
            className="rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              try {
                const res = await fetch(`/api/projects/${id}/retry`, { method: "POST" });
                if (!res.ok) {
                  const data = await res.json().catch(() => ({}));
                  showToast(data.error?.message || "Retry failed");
                }
                await load();
              } finally {
                setBusy(false);
              }
            }}
          >
            {t.retry}
          </button>
        )}
        </div>
      </header>

      {loadError ? (
        <div className="grid flex-1 place-items-center px-4 text-center">
          <div>
            <p className="text-sm font-semibold text-neutral-800">{loadError}</p>
            <p className="mt-1 text-xs text-neutral-500">即將回到 Home…</p>
          </div>
        </div>
      ) : !bootstrapped ? (
        <div className="flex min-h-0 flex-1 flex-col md:flex-row" aria-busy="true" aria-label="Loading project">
          <aside
            className="flex min-h-0 w-full flex-col border-b border-neutral-200 bg-neutral-50 md:w-[360px] md:shrink-0 md:border-b-0"
          >
            <div className="min-h-0 flex-1 space-y-3 overflow-hidden p-3">
              <div className="h-16 animate-pulse rounded-2xl bg-neutral-200/80" />
              <div className="h-24 animate-pulse rounded-2xl bg-neutral-200/60" />
              <div className="h-20 animate-pulse rounded-2xl bg-neutral-200/50" />
            </div>
            <div className="p-3">
              <div className="h-12 animate-pulse rounded-2xl border border-neutral-200 bg-white" />
            </div>
          </aside>
          <div className="hidden min-h-0 flex-1 flex-col bg-white md:flex">
            <div className="flex gap-2 border-b border-neutral-200 px-3 py-2">
              <div className="h-7 w-16 animate-pulse rounded-md bg-neutral-100" />
              <div className="h-7 w-16 animate-pulse rounded-md bg-neutral-100" />
              <div className="h-7 w-16 animate-pulse rounded-md bg-neutral-100" />
            </div>
            <div className="m-3 min-h-0 flex-1 animate-pulse rounded-2xl border border-neutral-100 bg-neutral-50" />
          </div>
        </div>
      ) : emptyChat ? (
        <div className="relay-home-hero flex min-h-0 flex-1 flex-col items-center justify-center px-4 pb-16">
          <EmptyHeroArt />
          <h1 className="mt-6 text-2xl font-semibold tracking-tight text-neutral-900">Relay</h1>
          <p className="mt-2 max-w-md text-center text-sm text-neutral-500">{t.homeTagline}</p>
          <div className="mt-6 w-full max-w-xl">
            <StarterChips
              starters={starters}
              selectedText={composer}
              onSelect={(fullText) => {
                setComposer(fullText);
                composerRef.current?.focus();
              }}
            />
            <div className="mt-4 flex items-end gap-2 rounded-2xl border border-neutral-200 bg-white p-2 shadow-sm">
              <textarea
                ref={composerRef}
                className="min-h-[52px] flex-1 resize-none bg-transparent p-2 text-sm outline-none"
                placeholder={t.homePlaceholder}
                value={composer}
                onChange={(e) => setComposer(e.target.value)}
                onKeyDown={(e) => {
                  // IME composing (pinyin etc.): Enter confirms candidate, don't send
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === "Enter" && !e.shiftKey) {
                    if (!shellPrefs.enterToSend) return;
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
        </div>
      ) : (
      <div ref={splitRef} className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <aside
          className="flex max-h-[48vh] min-h-0 w-full flex-col overflow-hidden border-b border-neutral-200 bg-neutral-50 md:max-h-none md:w-[var(--relay-chat-w)] md:shrink-0 md:border-b-0"
          style={{ ["--relay-chat-w" as string]: `${chatWidth}px` }}
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-3">
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} />
            ))}
            {pendingConfirmId && (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                  onClick={() => confirmIntent(true)}
                >
                  確認以此為構想
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs disabled:opacity-40"
                  onClick={() => confirmIntent(false)}
                >
                  先不要
                </button>
              </div>
            )}
            {clarifyPending &&
              !messages.some((m) => {
                try {
                  const a = m.activity_json ? JSON.parse(m.activity_json) : null;
                  return a?.type === "clarify" && a?.live && (a?.steps?.length || 0) > 0;
                } catch {
                  return false;
                }
              }) && (
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
                Mike 正在理解構想並準備對齊問題，請稍候…
              </div>
            )}
          </div>
          {shellPrefs.showChips && (
            <div className="shrink-0">
              <SuggestChips
                chips={chipsForStatus(statusNote, clarifyReady, hasProductCode, shellPrefs.lang)}
                disabled={busy || clarifyPending}
                onFill={(text) => {
                  setComposer(text);
                  composerRef.current?.focus();
                }}
                onAction={(action) => {
                  if (busy) return;
                  // Scope confirm is composer-only — no one-click confirm action
                  if (action === "retry") {
                    setBusy(true);
                    void fetch(`/api/projects/${id}/retry`, { method: "POST" })
                      .then(load)
                      .finally(() => setBusy(false));
                  }
                }}
              />
            </div>
          )}
          <div className="shrink-0 p-3">
            <div className="flex items-end gap-2 rounded-2xl border border-neutral-200 bg-white p-2 shadow-sm">
              <textarea
                ref={composerRef}
                className="min-h-[44px] flex-1 resize-none bg-transparent p-2 text-sm outline-none"
                placeholder={t.homePlaceholder}
                value={composer}
                onChange={(e) => setComposer(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === "Enter" && !e.shiftKey) {
                    if (!shellPrefs.enterToSend) return;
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

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize chat and preview"
          aria-valuenow={chatWidth}
          tabIndex={0}
          className={`relative hidden w-1.5 shrink-0 cursor-col-resize bg-neutral-200 transition-colors hover:bg-neutral-400 md:block ${draggingSplit ? "bg-neutral-500" : ""}`}
          onPointerDown={(e) => {
            e.preventDefault();
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            setDraggingSplit(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              setChatWidth((w) => {
                const next = e.key === "ArrowLeft" ? Math.max(240, w - 16) : Math.min(720, w + 16);
                chatWidthRef.current = next;
                try {
                  localStorage.setItem("relay.split.chatWidth", String(next));
                } catch {
                  /* ignore */
                }
                return next;
              });
            }
          }}
        >
          <span className="pointer-events-none absolute inset-y-0 -left-1 -right-1" />
        </div>

        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-neutral-200 bg-white px-2">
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
                onClick={() => selectPanel(key)}
                className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium ${panel === key ? "bg-neutral-100 text-neutral-900" : "text-neutral-500"}`}
              >
                {label}
              </button>
            ))}
            <div className="min-w-2 flex-1" />
            {panel === "preview" && (
              <div className="flex flex-wrap items-center gap-2 py-2">
                {(project?.status === "running" ||
                  project?.status === "verifying" ||
                  String(statusNote).toLowerCase().startsWith("auto-retry")) && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                    <svg className="h-3 w-3 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden>
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                      <path
                        className="opacity-80"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V2C5.373 2 0 7.373 0 14h2zm2 5.291A7.962 7.962 0 014 12H2c0 3.042 1.135 5.824 3 7.938l1-1.647z"
                      />
                    </svg>
                    {shellPrefs.lang === "en" ? "Live updating" : "隨建置更新中"}
                  </span>
                )}
                <div className="relay-seg inline-flex items-center rounded-full border border-neutral-200 p-0.5">
                  <button
                    type="button"
                    className={`relay-seg-btn rounded-full px-3 py-1 text-xs font-semibold ${device === "web" ? "relay-seg-active" : "text-neutral-500"}`}
                    onClick={() => setDevice("web")}
                  >
                    Web
                  </button>
                  <button
                    type="button"
                    className={`relay-seg-btn rounded-full px-3 py-1 text-xs font-semibold ${device === "mobile" ? "relay-seg-active" : "text-neutral-500"}`}
                    onClick={() => setDevice("mobile")}
                  >
                    Mobile
                  </button>
                </div>
                <button type="button" className="shrink-0 rounded-lg border border-neutral-200 px-2 py-1 text-xs" onClick={() => setPreviewRev((n) => n + 1)}>
                  Reload
                </button>
              </div>
            )}
            {panel === "code" && (
              <button type="button" className="my-2 shrink-0 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white" onClick={saveFile}>
                Save
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-hidden p-3">
            {panel === "preview" && (
              <div className={`relative mx-auto h-full overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm ${device === "mobile" ? "max-w-[390px]" : "w-full"}`}>
                {(statusNote === "draft" || statusNote === "awaiting_confirm") && !hasAppDist && !previewSrc ? (
                  <div className="grid h-full place-items-center p-6 text-center">
                    <div>
                      <EmptyHeroArt variant="panel" />
                      <p className="mt-4 text-sm font-medium text-neutral-700">
                        {hasProductCode
                          ? "程式碼已在，Preview 建置尚未完成"
                          : statusNote === "awaiting_confirm"
                            ? "跟 Mike 在對話裡對齊範圍"
                            : "Waiting for build"}
                      </p>
                      <p className="mt-1 text-xs text-neutral-500">
                        {hasProductCode
                          ? "點「接續現有程式碼建置」會從現有 workspace 接續；不會重頭對齊。"
                          : statusNote === "awaiting_confirm"
                            ? "直接回覆客製細節，確認後會先出 HTML 原型，再繼續正式開發。"
                            : "確認後會先寫 preview.html 原型，Preview 立刻有畫面。"}
                      </p>
                    </div>
                  </div>
                ) : !previewSrc ? (
                  <div className="grid h-full place-items-center p-6 text-center">
                    <div>
                      {(statusNote === "failed" || statusNote === "cancelled") && hasProductCode ? (
                        <>
                          <EmptyHeroArt variant="panel" />
                          <p className="mt-4 text-sm font-medium text-neutral-700">建置中斷，程式碼已保留</p>
                          <p className="mt-1 text-xs text-neutral-500">點「接續建置」從現有 frontend／backend 繼續；完成後 Preview 會更新。</p>
                        </>
                      ) : (
                        <>
                          <svg className="mx-auto h-7 w-7 animate-spin text-neutral-400" viewBox="0 0 24 24" fill="none" aria-hidden>
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                            <path
                              className="opacity-80"
                              fill="currentColor"
                              d="M4 12a8 8 0 018-8V2C5.373 2 0 7.373 0 14h2zm2 5.291A7.962 7.962 0 014 12H2c0 3.042 1.135 5.824 3 7.938l1-1.647z"
                            />
                          </svg>
                          <p className="mt-4 text-sm font-medium text-neutral-700">正在等預覽產出…</p>
                          <p className="mt-1 text-xs text-neutral-500">寫入後會建置；Preview 僅在產物變更時更新，不會一直重載</p>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <iframe
                    ref={previewIframeRef}
                    title="preview"
                    src={previewSrc}
                    className="h-full w-full border-0 bg-white"
                    // allow-same-origin: Vite app needs cookies + localStorage under /app/.
                    // Generated preview is project-scoped; still omit allow-top-navigation.
                    // No key={previewRev}: remounting the iframe on every rev felt like endless reload.
                    sandbox="allow-scripts allow-forms allow-same-origin"
                  />
                )}
              </div>
            )}
            {panel === "code" && (
              <div className="grid h-full grid-cols-[260px_1fr] overflow-hidden rounded-2xl border border-neutral-200 bg-white">
                <div className="overflow-auto border-r border-neutral-200 bg-neutral-50 px-1 py-1">
                  <FileTree files={files} activePath={filePath} onSelect={setFilePath} />
                </div>
                <div className="flex min-h-0 flex-col">
                  <div className="border-b border-neutral-200 px-3 py-2 font-mono text-xs text-neutral-500">
                    {filePath || "—"}
                  </div>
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
                      <div className="aspect-video bg-neutral-100">
                        {a.media_type === "image" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/projects/${id}/assets/file?name=${encodeURIComponent(a.filename)}`}
                            alt={a.filename}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="grid h-full place-items-center text-xs font-bold uppercase text-neutral-500">{a.media_type}</div>
                        )}
                      </div>
                      <div className="p-3">
                        <p className="text-sm font-semibold break-all">{a.filename}</p>
                        <p className="text-xs text-neutral-500">
                          {a.source}
                          {a.mock ? " · mock" : ""}
                        </p>
                      </div>
                    </article>
                  ))}
                  {!assets.length && (
                    <div className="col-span-full py-10 text-center">
                      <EmptyHeroArt variant="panel" />
                      <p className="mt-3 text-sm text-neutral-500">No assets in this filter yet.</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
      )}

      {toast ? (
        <div
          role="status"
          className="pointer-events-none fixed bottom-6 left-1/2 z-[80] max-w-[min(90vw,420px)] -translate-x-1/2 rounded-full bg-neutral-900 px-4 py-2 text-sm text-white shadow-lg"
        >
          <span className="font-semibold">{toast.title}</span>
          {toast.link ? <span className="ml-2 truncate text-neutral-300">{toast.link}</span> : null}
        </div>
      ) : null}
    </div>
    </AppShell>
  );
}

function MessageBubble({ message }: { message: Message }) {
  if (message.role === "user") {
    return (
      <div className="ml-auto max-w-[90%] rounded-2xl rounded-br-md bg-neutral-900 px-3.5 py-2.5 text-sm leading-relaxed text-white">
        <FormattedMessage text={message.body} className="text-white [&_strong]:text-white" />
      </div>
    );
  }
  let activity: {
    steps?: { text: string; action?: { label: string; more?: number } }[];
    processed?: number;
    version?: string;
    type?: string;
    stage?: string;
    live?: boolean;
  } | null = null;
  try {
    activity = message.activity_json ? JSON.parse(message.activity_json) : null;
  } catch {
    activity = null;
  }
  const name = message.role === "mike" ? "Mike" : message.role === "alex" ? "Alex" : "System";
  const role = message.role === "mike" ? "Team Leader" : message.role === "alex" ? "Engineer" : "Relay";
  const color = message.role === "mike" ? "bg-indigo-500" : message.role === "alex" ? "bg-sky-500" : "bg-neutral-500";

  // Hide internal/harness jargon that should never face the user (even if old messages still have it)
  const INTERNAL_STEP =
    /閒聊還是要做產品|啟動對齊\s*agent|整理你的補充|判斷這是|agent_classifying/i;
  const meaningfulSteps = (activity?.steps || [])
    .map((s) => ({ text: (s.text || "").trim() }))
    .filter((s) => s.text.length >= 2 && !INTERNAL_STEP.test(s.text));
  const live =
    Boolean(activity?.live) ||
    activity?.stage === "running" ||
    activity?.stage === "agent_running";
  // Show Cursor stream for clarify (live) and implement steps
  const showSteps =
    meaningfulSteps.length > 0 &&
    (activity?.type !== "clarify" || live || activity?.stage === "agent_running" || (activity?.steps?.length || 0) > 1);
  // Intent/clarify waiting with no stream lines yet — spinner only, no judgment copy
  const showLiveOnly = live && meaningfulSteps.length === 0;

  // Steps happened while the agent was working — show them before the final reply (time order)
  const bodyTrim = (message.body || "").trim();
  const looksLikeProgressOnly =
    bodyTrim.length < 16 ||
    /^[…．.\s（）0-9]*$/.test(bodyTrim) ||
    /^正在理解/.test(bodyTrim) ||
    /steps）$/.test(bodyTrim) ||
    /^…（\d+）$/.test(bodyTrim);
  // Never hide a real reply; only suppress progress placeholders while live
  const showBody = Boolean(bodyTrim) && !(live && looksLikeProgressOnly);

  return (
    <div className="max-w-[95%] space-y-2">
      <div className="flex items-center gap-2 text-xs text-neutral-500">
        <span className={`grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold text-white ${color}`}>
          {name[0]}
        </span>
        <strong className="text-neutral-900">{name}</strong>
        <span>| {role}</span>
      </div>
      {showLiveOnly && (
        <div className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm font-semibold text-neutral-700">
          <svg className="h-3.5 w-3.5 shrink-0 animate-spin text-neutral-500" viewBox="0 0 24 24" fill="none" aria-hidden>
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
            <path
              className="opacity-80"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V2C5.373 2 0 7.373 0 14h2zm2 5.291A7.962 7.962 0 014 12H2c0 3.042 1.135 5.824 3 7.938l1-1.647z"
            />
          </svg>
          <span>進行中</span>
        </div>
      )}
      {showSteps && (
        <details open={live || undefined} className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-semibold text-neutral-700">
            {live && (
              <svg
                className="h-3.5 w-3.5 shrink-0 animate-spin text-neutral-500"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden
              >
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                <path
                  className="opacity-80"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V2C5.373 2 0 7.373 0 14h2zm2 5.291A7.962 7.962 0 014 12H2c0 3.042 1.135 5.824 3 7.938l1-1.647z"
                />
              </svg>
            )}
            <span>{live ? `進行中 · ${meaningfulSteps.length} steps` : `${meaningfulSteps.length} steps`}</span>
          </summary>
          <div className="max-h-64 space-y-2 overflow-auto border-t border-neutral-100 px-3 py-3">
            {meaningfulSteps.map((s, i) => {
              const isLast = i === meaningfulSteps.length - 1;
              return (
                <div key={`${i}-${s.text.slice(0, 24)}`} className="relative border-l border-dashed border-neutral-300 pl-3">
                  <p className="flex items-start gap-2 whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-neutral-700">
                    <span className="min-w-0 flex-1 break-all">{s.text}</span>
                    {live && isLast && (
                      <svg
                        className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-neutral-400"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden
                      >
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                        <path
                          className="opacity-80"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V2C5.373 2 0 7.373 0 14h2zm2 5.291A7.962 7.962 0 014 12H2c0 3.042 1.135 5.824 3 7.938l1-1.647z"
                        />
                      </svg>
                    )}
                  </p>
                </div>
              );
            })}
          </div>
        </details>
      )}
      {showBody && (
        <div className="rounded-2xl rounded-tl-md border border-neutral-200 bg-white px-3.5 py-3 shadow-sm">
          <FormattedMessage text={message.body} className="text-neutral-800" />
        </div>
      )}
      {activity?.version && (
        <span className="inline-flex rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-semibold text-neutral-600">
          {activity.version}
        </span>
      )}
    </div>
  );
}
