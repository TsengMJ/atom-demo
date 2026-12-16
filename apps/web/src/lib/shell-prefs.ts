export type ShellTheme = "light" | "dark" | "system";
export type ShellDensity = "comfy" | "compact";
export type PanelKey = "preview" | "code" | "assets";

export type ShellPreferences = {
  railDefault: boolean;
  collapse: { home: boolean; ws: boolean };
  enterToSend: boolean;
  showChips: boolean;
  autoPreview: boolean;
  theme: ShellTheme;
  density: ShellDensity;
  chatWidth: number;
  displayName: string;
  lang: string;
  panels: Record<string, PanelKey>;
};

const KEY = "relay.shell.prefs";
const COLLAPSE_KEY = "relay.proto.collapse"; // align prototype / plan naming
const CHAT_W_KEY = "relay.split.chatWidth";

export const DEFAULT_PREFS: ShellPreferences = {
  railDefault: true,
  collapse: { home: false, ws: true },
  enterToSend: true,
  showChips: true,
  autoPreview: true,
  theme: "light",
  density: "comfy",
  chatWidth: 340,
  displayName: "",
  lang: "zh-Hant",
  panels: {},
};

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

export function loadShellPrefs(): ShellPreferences {
  if (!canUseStorage()) return { ...DEFAULT_PREFS, collapse: { ...DEFAULT_PREFS.collapse }, panels: {} };
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<ShellPreferences>) : {};
    const collapseRaw = localStorage.getItem(COLLAPSE_KEY);
    const collapse = collapseRaw ? (JSON.parse(collapseRaw) as { home?: boolean; ws?: boolean }) : {};
    const chatW = Number(localStorage.getItem(CHAT_W_KEY));
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      collapse: {
        home: typeof collapse.home === "boolean" ? collapse.home : parsed.collapse?.home ?? DEFAULT_PREFS.collapse.home,
        ws: typeof collapse.ws === "boolean" ? collapse.ws : parsed.collapse?.ws ?? DEFAULT_PREFS.collapse.ws,
      },
      panels: { ...(parsed.panels || {}) },
      chatWidth: Number.isFinite(chatW) && chatW >= 240 && chatW <= 720 ? chatW : parsed.chatWidth ?? DEFAULT_PREFS.chatWidth,
      railDefault: typeof parsed.railDefault === "boolean" ? parsed.railDefault : DEFAULT_PREFS.railDefault,
    };
  } catch {
    return { ...DEFAULT_PREFS, collapse: { ...DEFAULT_PREFS.collapse }, panels: {} };
  }
}

export function saveShellPrefs(prefs: ShellPreferences): void {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
    localStorage.setItem(COLLAPSE_KEY, JSON.stringify(prefs.collapse));
    localStorage.setItem(CHAT_W_KEY, String(prefs.chatWidth));
  } catch {
    /* ignore */
  }
}

export function applyTheme(theme: ShellTheme): void {
  if (typeof document === "undefined") return;
  let dark = theme === "dark";
  if (theme === "system") {
    dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  document.body.classList.toggle("theme-dark", dark);
  document.documentElement.classList.toggle("theme-dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function applyDensity(density: ShellDensity): void {
  if (typeof document === "undefined") return;
  document.body.classList.toggle("density-compact", density === "compact");
}

export function getPanelForProject(prefs: ShellPreferences, projectId: string): PanelKey {
  return prefs.panels[projectId] || "preview";
}

export function setPanelForProject(prefs: ShellPreferences, projectId: string, panel: PanelKey): ShellPreferences {
  return { ...prefs, panels: { ...prefs.panels, [projectId]: panel } };
}
