"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ProjectRail, type RailProject } from "@/components/ProjectRail";
import { SettingsSheet } from "@/components/SettingsSheet";
import {
  applyDensity,
  applyTheme,
  loadShellPrefs,
  saveShellPrefs,
  type ShellPreferences,
} from "@/lib/shell-prefs";
import { applyDocumentLang, shellCopy } from "@/lib/shell-copy";

type MeUser = { id: string; displayName: string; accountLabel: string };

export function AppShell({
  children,
  activeProjectId = null,
  variant = "home",
  onPrefsChange,
}: {
  children: React.ReactNode;
  activeProjectId?: string | null;
  variant?: "home" | "workspace" | "list";
  onPrefsChange?: (prefs: ShellPreferences) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [prefs, setPrefs] = useState<ShellPreferences>(() => loadShellPrefs());
  const [projects, setProjects] = useState<RailProject[]>([]);
  const [user, setUser] = useState<MeUser | null>(null);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetPage, setSheetPage] = useState<"settings" | "prefs" | "appearance">("settings");
  const [ready, setReady] = useState(false);

  const collapsed = variant === "workspace" ? prefs.collapse.ws : prefs.collapse.home;

  const isWorkspaceRoute = Boolean(pathname?.match(/^\/projects\/[^/]+$/));
  /** Share-only viewers may hit workspace without a session (FR-017). */
  const allowAnonymousShare = isWorkspaceRoute;

  const refreshProjects = useCallback(async () => {
    const res = await fetch("/api/projects");
    if (res.status === 401) {
      if (!allowAnonymousShare) router.replace("/login");
      setProjects([]);
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    setProjects(data.projects || []);
  }, [router, allowAnonymousShare]);

  useEffect(() => {
    applyTheme(prefs.theme);
    applyDensity(prefs.density);
    applyDocumentLang(prefs.lang);
    let cancelled = false;
    (async () => {
      try {
        const me = await fetch("/api/auth/me");
        const data = await me.json().catch(() => ({}));
        if (cancelled) return;
        setAuthEnabled(Boolean(data.authEnabled));
        if (data.authEnabled && me.status === 401 && !allowAnonymousShare) {
          router.replace("/login");
          return;
        }
        if (data.user) setUser(data.user);
        await refreshProjects();
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router, refreshProjects, prefs.theme, allowAnonymousShare]);

  useEffect(() => {
    if (prefs.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [prefs.theme]);

  function updatePrefs(next: ShellPreferences) {
    setPrefs(next);
    saveShellPrefs(next);
    applyTheme(next.theme);
    applyDensity(next.density);
    applyDocumentLang(next.lang);
    onPrefsChange?.(next);
  }

  const copy = shellCopy(prefs.lang);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 900px)");
    const applyNarrow = () => {
      if (!mq.matches) return;
      setPrefs((prev) => {
        if (prev.collapse.home && prev.collapse.ws) return prev;
        const next = { ...prev, collapse: { home: true, ws: true } };
        saveShellPrefs(next);
        return next;
      });
    };
    applyNarrow();
    mq.addEventListener("change", applyNarrow);
    return () => mq.removeEventListener("change", applyNarrow);
  }, []);

  function toggleCollapse() {
    const next = {
      ...prefs,
      collapse: {
        ...prefs.collapse,
        ...(variant === "workspace" ? { ws: !prefs.collapse.ws } : { home: !prefs.collapse.home }),
      },
    };
    // Keep railDefault in sync when toggling workspace
    if (variant === "workspace") next.railDefault = next.collapse.ws;
    updatePrefs(next);
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  async function retryProject(id: string) {
    await fetch(`/api/projects/${id}/retry`, { method: "POST" });
    await refreshProjects();
    router.push(`/projects/${id}`);
  }

  async function deleteProject(id: string) {
    if (!confirm("Delete this project? This cannot be undone.")) return;
    const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error?.message || "Delete failed");
      return;
    }
    await refreshProjects();
    if (activeProjectId === id || pathname?.includes(id)) router.push("/");
  }

  if (!ready) {
    return (
      <div className="grid min-h-screen place-items-center bg-neutral-100 text-sm text-neutral-500">
        Loading…
      </div>
    );
  }

  return (
    <div className="flex h-dvh overflow-hidden">
      <ProjectRail
        projects={projects}
        activeId={activeProjectId}
        collapsed={collapsed}
        displayName={prefs.displayName || user?.displayName || "User"}
        accountLabel={user?.accountLabel || (authEnabled ? "—" : "local")}
        copy={copy}
        onToggleCollapse={toggleCollapse}
        onNewProject={() => {
          router.push("/?new=1");
        }}
        onOpenProject={(id) => router.push(`/projects/${id}`)}
        onOpenSettings={(page) => {
          setSheetPage(page);
          setSheetOpen(true);
        }}
        onSignOut={authEnabled ? signOut : undefined}
        onRetry={retryProject}
        onDelete={deleteProject}
        onOpenAllProjects={() => router.push("/projects")}
      />
      <div
        className={`flex min-h-0 min-w-0 flex-1 flex-col ${
          variant === "workspace" ? "overflow-hidden" : "overflow-auto"
        }`}
      >
        {children}
      </div>
      {sheetOpen && (
        <SettingsSheet
          initialPage={sheetPage}
          prefs={prefs}
          accountLabel={user?.accountLabel || ""}
          onClose={() => setSheetOpen(false)}
          onChange={updatePrefs}
          onSave={(next) => {
            updatePrefs(next);
            setSheetOpen(false);
          }}
        />
      )}
    </div>
  );
}
