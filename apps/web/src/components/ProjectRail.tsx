"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { plainStatus, statusDotClass } from "@/lib/status-copy";
import { shellCopy } from "@/lib/shell-copy";
import {
  ensureProjectMeta,
  loadAllProjectMeta,
  updateProjectMeta,
  type ProjectMeta,
  type ProjectTone,
} from "@/lib/project-meta";
import { ProjectMetaSheet } from "@/components/ProjectMetaSheet";

export type RailProject = {
  id: string;
  title: string;
  status: string;
  updated_at: string;
};

function relativeMeta(iso: string, en = false): string {
  try {
    const t = new Date(iso).getTime();
    const diff = Date.now() - t;
    if (diff < 60_000) return en ? "just now" : "剛剛";
    if (diff < 3600_000) {
      const n = Math.floor(diff / 60_000);
      return en ? `${n}m` : `${n} 分前`;
    }
    if (diff < 86400_000) {
      const n = Math.floor(diff / 3600_000);
      return en ? `${n}h` : `${n} 時前`;
    }
    return new Date(iso).toLocaleDateString(en ? "en" : "zh-Hant");
  } catch {
    return "";
  }
}

export function ProjectRail({
  projects,
  activeId,
  collapsed,
  displayName,
  accountLabel,
  copy = shellCopy("zh-Hant"),
  onToggleCollapse,
  onNewProject,
  onOpenProject,
  onOpenSettings,
  onSignOut,
  onRetry,
  onDelete,
  onOpenAllProjects,
}: {
  projects: RailProject[];
  activeId?: string | null;
  collapsed: boolean;
  displayName: string;
  accountLabel: string;
  copy?: ReturnType<typeof shellCopy>;
  onToggleCollapse: () => void;
  onNewProject: () => void;
  onOpenProject: (id: string) => void;
  onOpenSettings: (page: "settings" | "prefs" | "appearance") => void;
  onSignOut?: () => void;
  onRetry: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenAllProjects: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [tip, setTip] = useState<{ title: string; sub: string; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [metaMap, setMetaMap] = useState<Record<string, ProjectMeta>>({});
  const [rowMenuId, setRowMenuId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const dragStartX = useRef(0);
  const dragStartCollapsed = useRef(collapsed);
  const initials = displayName.trim().slice(0, 2).toUpperCase() || "??";

  useEffect(() => {
    const next: Record<string, ProjectMeta> = { ...loadAllProjectMeta() };
    for (const p of projects) {
      next[p.id] = ensureProjectMeta(p.id);
    }
    setMetaMap(next);
  }, [projects]);

  useEffect(() => {
    if (!rowMenuId) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("[data-rail-row-menu]")) return;
      setRowMenuId(null);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [rowMenuId]);

  function showTip(el: HTMLElement, title: string, sub: string) {
    if (!collapsed) return;
    const r = el.getBoundingClientRect();
    const tipW = 240;
    const pad = 8;
    let x = r.right + 10;
    let y = r.top + r.height / 2;
    if (typeof window !== "undefined") {
      x = Math.min(x, window.innerWidth - tipW - pad);
      x = Math.max(pad, x);
      y = Math.min(Math.max(40, y), window.innerHeight - 40);
    }
    setTip({ title, sub, x, y });
  }

  const endRailDrag = useCallback(
    (clientX: number) => {
      const dx = clientX - dragStartX.current;
      const startedCollapsed = dragStartCollapsed.current;
      if (startedCollapsed && dx > 48 && collapsed) onToggleCollapse();
      else if (!startedCollapsed && dx < -48 && !collapsed) onToggleCollapse();
      setDragging(false);
    },
    [collapsed, onToggleCollapse]
  );

  function onRailDragStart(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setTip(null);
    setMenuOpen(false);
    setRowMenuId(null);
    dragStartX.current = e.clientX;
    dragStartCollapsed.current = collapsed;
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onRailDragMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const dx = e.clientX - dragStartX.current;
    const el = e.currentTarget.closest(".relay-rail") as HTMLElement | null;
    if (!el) return;
    if (dragStartCollapsed.current) {
      el.dataset.railDrag = dx > 48 ? "open" : "closed";
    } else {
      el.dataset.railDrag = dx < -48 ? "closed" : "open";
    }
  }

  function onRailDragEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const el = e.currentTarget.closest(".relay-rail") as HTMLElement | null;
    if (el) delete el.dataset.railDrag;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    endRailDrag(e.clientX);
  }

  const editing = editId ? projects.find((p) => p.id === editId) : null;
  const editingMeta = editId ? metaMap[editId] : null;

  return (
    <>
      <aside
        className={`relay-rail relative z-20 flex shrink-0 flex-col border-r border-neutral-200 ${
          dragging ? "" : "transition-[width]"
        } ${collapsed ? "w-14 overflow-visible px-1.5 py-2" : "w-[248px] overflow-x-clip overflow-y-hidden p-2"}`}
      >
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={collapsed ? copy.expandSidebar : copy.collapseSidebar}
          title={collapsed ? "向右拖拉開側欄" : "向左拖拉收合側欄"}
          className={`relay-rail-resize ${dragging ? "relay-rail-resize-active" : ""}`}
          onPointerDown={onRailDragStart}
          onPointerMove={onRailDragMove}
          onPointerUp={onRailDragEnd}
          onPointerCancel={onRailDragEnd}
          onDoubleClick={(e) => {
            e.preventDefault();
            onToggleCollapse();
          }}
        />
        <div
          className={`mb-2 flex shrink-0 items-center gap-1 px-0.5 ${
            collapsed ? "flex-col justify-center" : "gap-2 px-1"
          }`}
        >
          <div className="relay-brand-mark grid h-7 w-7 place-items-center rounded-lg bg-neutral-900 text-xs font-bold text-white">R</div>
          {!collapsed && <span className="text-sm font-semibold tracking-tight">Relay</span>}
          <button
            type="button"
            title={collapsed ? copy.expandSidebar : copy.collapseSidebar}
            onClick={onToggleCollapse}
            className={`grid h-7 w-7 place-items-center rounded-md text-neutral-500 hover:bg-neutral-200/80 ${collapsed ? "" : "ml-auto"}`}
          >
            {collapsed ? "»" : "«"}
          </button>
        </div>

        <button
          type="button"
          onClick={onNewProject}
          onMouseEnter={(e) => showTip(e.currentTarget, copy.newProject, copy.homePlaceholder)}
          onMouseLeave={() => setTip(null)}
          className={`relay-rail-new mb-3 flex shrink-0 items-center gap-2 rounded-xl border text-sm font-semibold shadow-sm ${
            collapsed ? "h-10 w-10 justify-center self-center p-0" : "w-full px-3 py-2"
          }`}
        >
          <span className="relay-rail-new-plus grid h-5 w-5 place-items-center rounded-md bg-neutral-900 text-xs text-white">＋</span>
          {!collapsed && <span>{copy.newProject}</span>}
        </button>

        {!collapsed && (
          <div className="mb-1.5 flex shrink-0 items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{copy.projects}</span>
            <button type="button" className="text-[11px] font-medium text-neutral-500 hover:text-neutral-800" onClick={onOpenAllProjects}>
              {copy.allProjects}
            </button>
          </div>
        )}

        <div
          className={`min-h-0 flex-1 overflow-y-auto ${
            collapsed ? "flex flex-col items-center gap-2.5 py-0.5" : "space-y-1.5"
          }`}
        >
          {!collapsed && projects.length === 0 && (
            <p className="px-2.5 py-3 text-xs text-neutral-500">{copy.noProjectsRail}</p>
          )}
          {projects.map((p) => {
            const plain = plainStatus(p.status, copy.nextStep === "Next" ? "en" : "zh-Hant");
            const meta = metaMap[p.id];
            const tone = meta?.tone ?? 0;
            const label = meta?.displayName?.trim() || p.title || "Untitled";
            const showQuick =
              !collapsed && (p.status === "failed" || p.status === "cancelled" || p.status === "draft");
            return (
              <div
                key={p.id}
                className={`relay-rail-item group relative flex shrink-0 items-center rounded-xl relay-rail-tone-${tone} ${
                  activeId === p.id ? "relay-rail-item-active" : ""
                } ${collapsed ? "relay-rail-item-collapsed h-10 w-10 justify-center" : "relay-rail-item-row"}`}
                onContextMenu={(e) => {
                  if (collapsed) return;
                  e.preventDefault();
                  setRowMenuId(p.id);
                  setTip(null);
                }}
              >
                <button
                  type="button"
                  className={`flex min-w-0 flex-1 items-center gap-2 text-left ${collapsed ? "h-10 w-10 justify-center p-0" : "px-2.5 py-2"}`}
                  onClick={() => onOpenProject(p.id)}
                  onMouseEnter={(e) => showTip(e.currentTarget, label, `${plain.label} · ${relativeMeta(p.updated_at, copy.nextStep === "Next")}`)}
                  onMouseLeave={() => setTip(null)}
                  onFocus={(e) => showTip(e.currentTarget, label, `${plain.label} · ${relativeMeta(p.updated_at, copy.nextStep === "Next")}`)}
                  onBlur={() => setTip(null)}
                  aria-label={label}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass(p.status)}`} />
                  {!collapsed && (
                    <>
                      <span className="flex-1 truncate text-[13px] font-medium text-neutral-800">{label}</span>
                      {!showQuick && <span className="shrink-0 text-[11px] text-neutral-400">{relativeMeta(p.updated_at, copy.nextStep === "Next")}</span>}
                    </>
                  )}
                </button>
                {!collapsed && (
                  <button
                    type="button"
                    data-rail-row-menu
                    title="專案選單"
                    className="mr-1 grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs text-neutral-500 opacity-0 hover:bg-black/[0.06] group-hover:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTip(null);
                      setRowMenuId((cur) => (cur === p.id ? null : p.id));
                    }}
                  >
                    ⋯
                  </button>
                )}
                {showQuick && (
                  <span className="mr-1 hidden gap-0.5 group-hover:inline-flex">
                    {(p.status === "failed" || p.status === "cancelled") && (
                      <button type="button" title={copy.retry} className="grid h-6 w-6 place-items-center rounded-md text-xs text-neutral-500 hover:bg-neutral-100" onClick={() => onRetry(p.id)}>
                        ↻
                      </button>
                    )}
                    <button type="button" title={copy.delete} className="grid h-6 w-6 place-items-center rounded-md text-xs text-neutral-500 hover:bg-red-50 hover:text-red-600" onClick={() => onDelete(p.id)}>
                      ×
                    </button>
                  </span>
                )}
                {rowMenuId === p.id && !collapsed && (
                  <div
                    data-rail-row-menu
                    className="absolute right-1 top-9 z-40 w-40 rounded-xl border border-neutral-200 bg-white p-1 shadow-lg"
                  >
                    <button
                      type="button"
                      className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-50"
                      onClick={() => {
                        setRowMenuId(null);
                        setEditId(p.id);
                      }}
                    >
                      專案設定…
                    </button>
                    <button
                      type="button"
                      className="block w-full rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                      onClick={() => {
                        setRowMenuId(null);
                        onDelete(p.id);
                      }}
                    >
                      {copy.delete}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="relative mt-2 border-t border-neutral-200 pt-2">
          {menuOpen && (
            <div className={`absolute bottom-full z-40 mb-2 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg ${collapsed ? "left-full ml-2 w-52" : "inset-x-0"}`}>
              <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-50" onClick={() => { setMenuOpen(false); onOpenSettings("settings"); }}>{copy.settings}</button>
              <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-50" onClick={() => { setMenuOpen(false); onOpenSettings("prefs"); }}>{copy.preferences}</button>
              <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-50" onClick={() => { setMenuOpen(false); onOpenSettings("appearance"); }}>{copy.appearance}</button>
              {onSignOut && (
                <>
                  <hr className="my-1 border-neutral-100" />
                  <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50" onClick={() => { setMenuOpen(false); onSignOut(); }}>{copy.signOut}</button>
                </>
              )}
            </div>
          )}
          <button
            type="button"
            className={`flex w-full items-center gap-2 rounded-xl px-2 py-2 hover:bg-black/[0.04] ${collapsed ? "justify-center" : ""}`}
            onClick={() => {
              setTip(null);
              setMenuOpen((v) => !v);
            }}
            onMouseEnter={(e) => {
              if (menuOpen) return;
              showTip(e.currentTarget, displayName, copy.accountMenu);
            }}
            onMouseLeave={() => setTip(null)}
          >
            <span className="relay-avatar grid h-7 w-7 place-items-center rounded-full bg-neutral-800 text-[10px] font-bold text-white">{initials}</span>
            {!collapsed && (
              <span className="min-w-0 flex-1 text-left">
                <strong className="block truncate text-[13px]">{displayName}</strong>
                <span className="block truncate text-[11px] text-neutral-500">{accountLabel}</span>
              </span>
            )}
          </button>
        </div>
      </aside>

      {tip && (
        <div
          className="relay-rail-tip pointer-events-none fixed z-50 max-w-[240px] -translate-y-1/2 rounded-[10px] px-2.5 py-2 shadow-lg"
          style={{ left: tip.x, top: tip.y }}
        >
          <div className="text-[13px] font-semibold leading-snug">{tip.title}</div>
          {tip.sub && <div className="relay-rail-tip-sub mt-0.5 text-[11px]">{tip.sub}</div>}
        </div>
      )}

      <ProjectMetaSheet
        open={Boolean(editing)}
        projectId={editId || ""}
        fallbackTitle={editing?.title || "Untitled"}
        initialName={editingMeta?.displayName || ""}
        initialTone={(editingMeta?.tone ?? 0) as ProjectTone}
        onClose={() => setEditId(null)}
        onSave={({ displayName: nextName, tone }) => {
          if (!editId) return;
          const saved = updateProjectMeta(editId, { displayName: nextName, tone });
          setMetaMap((prev) => ({ ...prev, [editId]: saved }));
          setEditId(null);
        }}
      />
    </>
  );
}
