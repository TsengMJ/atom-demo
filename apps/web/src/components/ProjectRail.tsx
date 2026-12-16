"use client";

import { useState } from "react";
import { plainStatus, statusDotClass } from "@/lib/status-copy";
import { shellCopy } from "@/lib/shell-copy";

export type RailProject = {
  id: string;
  title: string;
  status: string;
  updated_at: string;
};

function relativeMeta(iso: string): string {
  try {
    const t = new Date(iso).getTime();
    const diff = Date.now() - t;
    if (diff < 60_000) return "剛剛";
    if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m`;
    if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h`;
    return new Date(iso).toLocaleDateString();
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
  const initials = displayName.trim().slice(0, 2).toUpperCase() || "??";

  function showTip(el: HTMLElement, title: string, sub: string) {
    if (!collapsed) return;
    const r = el.getBoundingClientRect();
    setTip({ title, sub, x: r.right + 10, y: r.top + r.height / 2 });
  }

  return (
    <>
      <aside
        className={`relay-rail flex shrink-0 flex-col border-r border-neutral-200 bg-neutral-50 transition-[width] ${
          collapsed ? "w-14 overflow-visible px-1.5 py-2" : "w-[248px] overflow-hidden p-2"
        }`}
      >
        <div className={`mb-2 flex items-center gap-2 px-1 ${collapsed ? "justify-center" : ""}`}>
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
          className={`relay-rail-new mb-2 flex items-center gap-2 rounded-xl border border-neutral-200 bg-white text-sm font-semibold text-neutral-700 shadow-sm hover:bg-neutral-50 ${
            collapsed ? "h-10 w-10 justify-center self-center p-0" : "w-full px-3 py-2"
          }`}
        >
          <span className="relay-rail-new-plus grid h-5 w-5 place-items-center rounded-md bg-neutral-900 text-xs text-white">＋</span>
          {!collapsed && <span>{copy.newProject}</span>}
        </button>

        {!collapsed && (
          <div className="mb-1 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{copy.projects}</span>
            <button type="button" className="text-[11px] font-medium text-neutral-500 hover:text-neutral-800" onClick={onOpenAllProjects}>
              {copy.allProjects}
            </button>
          </div>
        )}

        <div className={`min-h-0 flex-1 space-y-0.5 overflow-y-auto ${collapsed ? "flex flex-col items-center overflow-visible" : ""}`}>
          {!collapsed && projects.length === 0 && (
            <p className="px-2.5 py-3 text-xs text-neutral-500">{copy.noProjectsRail}</p>
          )}
          {projects.map((p) => {
            const plain = plainStatus(p.status);
            const showQuick =
              !collapsed && (p.status === "failed" || p.status === "cancelled" || p.status === "draft");
            return (
              <div
                key={p.id}
                className={`relay-rail-item group relative flex items-center rounded-xl ${
                  activeId === p.id ? "relay-rail-item-active bg-white" : "hover:bg-black/[0.04]"
                } ${collapsed ? "h-10 w-10 justify-center" : ""}`}
              >
                <button
                  type="button"
                  className={`flex min-w-0 flex-1 items-center gap-2 text-left ${collapsed ? "h-10 w-10 justify-center p-0" : "px-2.5 py-2"}`}
                  onClick={() => onOpenProject(p.id)}
                  onMouseEnter={(e) => showTip(e.currentTarget, p.title || "Untitled", `${plain.label} · ${relativeMeta(p.updated_at)}`)}
                  onMouseLeave={() => setTip(null)}
                  onFocus={(e) => showTip(e.currentTarget, p.title || "Untitled", `${plain.label} · ${relativeMeta(p.updated_at)}`)}
                  onBlur={() => setTip(null)}
                  aria-label={p.title || "Untitled"}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass(p.status)}`} />
                  {!collapsed && (
                    <>
                      <span className="flex-1 truncate text-[13px] font-medium text-neutral-800">{p.title || "Untitled"}</span>
                      {!showQuick && <span className="shrink-0 text-[11px] text-neutral-400">{relativeMeta(p.updated_at)}</span>}
                    </>
                  )}
                </button>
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
          className="pointer-events-none fixed z-50 max-w-[240px] -translate-y-1/2 rounded-[10px] bg-neutral-900 px-2.5 py-2 text-white shadow-lg"
          style={{ left: tip.x, top: tip.y }}
        >
          <div className="text-[13px] font-semibold leading-snug">{tip.title}</div>
          {tip.sub && <div className="mt-0.5 text-[11px] text-neutral-400">{tip.sub}</div>}
        </div>
      )}
    </>
  );
}
