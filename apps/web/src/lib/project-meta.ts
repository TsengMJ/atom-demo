/** Per-project UI prefs (sidebar label + color). Local-only for now. */

export const PROJECT_TONE_COUNT = 16;

export type ProjectTone =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15;

export type ProjectMeta = {
  displayName?: string;
  tone: ProjectTone;
};

const KEY = "relay.project.meta.v1";

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

function clampTone(n: number): ProjectTone {
  if (!Number.isFinite(n)) return 0;
  return (((Math.trunc(n) % PROJECT_TONE_COUNT) + PROJECT_TONE_COUNT) % PROJECT_TONE_COUNT) as ProjectTone;
}

export function loadAllProjectMeta(): Record<string, ProjectMeta> {
  if (!canUseStorage()) return {};
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<ProjectMeta>>;
    const out: Record<string, ProjectMeta> = {};
    for (const [id, v] of Object.entries(parsed || {})) {
      if (!v || typeof v !== "object") continue;
      out[id] = {
        displayName: typeof v.displayName === "string" ? v.displayName : undefined,
        tone: clampTone(Number(v.tone)),
      };
    }
    return out;
  } catch {
    return {};
  }
}

function saveAll(meta: Record<string, ProjectMeta>) {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(meta));
  } catch {
    /* ignore */
  }
}

/** Pick a random tone, preferring ones least used among known projects. */
export function pickRandomTone(existing: Record<string, ProjectMeta> = loadAllProjectMeta()): ProjectTone {
  const counts = Array.from({ length: PROJECT_TONE_COUNT }, () => 0);
  for (const m of Object.values(existing)) {
    counts[clampTone(m.tone)] += 1;
  }
  const min = Math.min(...counts);
  const candidates = counts.map((c, i) => (c === min ? i : -1)).filter((i) => i >= 0);
  const pick =
    candidates[Math.floor(Math.random() * candidates.length)] ??
    Math.floor(Math.random() * PROJECT_TONE_COUNT);
  return pick as ProjectTone;
}

/** Ensure each project has a persisted random tone (stable after first assign). */
export function ensureProjectMeta(projectId: string): ProjectMeta {
  const all = loadAllProjectMeta();
  const cur = all[projectId];
  if (cur && typeof cur.tone === "number") return cur;
  const next: ProjectMeta = { tone: pickRandomTone(all), displayName: cur?.displayName };
  all[projectId] = next;
  saveAll(all);
  return next;
}

export function getProjectMeta(projectId: string): ProjectMeta | null {
  return loadAllProjectMeta()[projectId] || null;
}

export function updateProjectMeta(projectId: string, patch: Partial<ProjectMeta>): ProjectMeta {
  const all = loadAllProjectMeta();
  const prev = all[projectId] || { tone: pickRandomTone(all) };
  const next: ProjectMeta = {
    tone: typeof patch.tone === "number" ? clampTone(patch.tone) : prev.tone,
    displayName:
      patch.displayName !== undefined
        ? patch.displayName.trim() || undefined
        : prev.displayName,
  };
  all[projectId] = next;
  saveAll(all);
  return next;
}

export function railLabel(projectId: string, fallbackTitle: string): string {
  const m = getProjectMeta(projectId);
  const custom = m?.displayName?.trim();
  return custom || fallbackTitle || "Untitled";
}
