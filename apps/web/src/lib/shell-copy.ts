export type ShellLang = "zh-Hant" | "en";

type Copy = {
  newProject: string;
  projects: string;
  allProjects: string;
  allProjectsTitle: string;
  allProjectsHint: string;
  noProjects: string;
  noProjectsRail: string;
  settings: string;
  preferences: string;
  appearance: string;
  signOut: string;
  displayName: string;
  account: string;
  language: string;
  dangerZone: string;
  dangerHint: string;
  clearAll: string;
  cancel: string;
  save: string;
  done: string;
  theme: string;
  density: string;
  chatWidth: string;
  homeTagline: string;
  homePlaceholder: string;
  enterHint: string;
  creating: string;
  creatingHint: string;
  nextStep: string;
  expandSidebar: string;
  collapseSidebar: string;
  rename: string;
  delete: string;
  retry: string;
  share: string;
  accountMenu: string;
  railDefault: string;
  railDefaultHint: string;
  enterToSend: string;
  enterToSendHint: string;
  showChips: string;
  showChipsHint: string;
  autoPreview: string;
  autoPreviewHint: string;
  comfortable: string;
  compact: string;
  narrow: string;
  defaultW: string;
  wide: string;
};

const ZH: Copy = {
  newProject: "New project",
  projects: "Projects",
  allProjects: "全部",
  allProjectsTitle: "全部專案",
  allProjectsHint: "次要總覽 · 預設入口仍是 Home 對話",
  noProjects: "尚無專案 · 從 New project 開始",
  noProjectsRail: "尚無專案 · 用上方 New project 開始",
  settings: "設定",
  preferences: "偏好設定",
  appearance: "外觀",
  signOut: "登出",
  displayName: "顯示名稱",
  account: "帳號",
  language: "語言",
  dangerZone: "危險操作",
  dangerHint: "清空此帳號下全部專案。需二次確認，且無法復原。",
  clearAll: "清空全部專案…",
  cancel: "取消",
  save: "儲存",
  done: "完成",
  theme: "主題",
  density: "密度",
  chatWidth: "對話欄預設寬度",
  homeTagline: "用一句話描述要做的 App — 或選一個 starter。團隊會判斷何時是構想。",
  homePlaceholder: "Ask the team to bring your idea to life",
  enterHint: "Enter 送出 · 開新專案並進入 workspace",
  creating: "正在建立專案…",
  creatingHint: "準備把你的構想交給團隊",
  nextStep: "下一步",
  expandSidebar: "展開側欄",
  collapseSidebar: "收合側欄",
  rename: "重新命名專案",
  delete: "刪除",
  retry: "重試",
  share: "分享",
  accountMenu: "帳號選單",
  railDefault: "工作區側欄預設收合",
  railDefaultHint: "開發頁預設縮成 icon rail",
  enterToSend: "Enter 送出",
  enterToSendHint: "Shift+Enter 換行",
  showChips: "顯示建議 chips",
  showChipsHint: "依狀態顯示建議",
  autoPreview: "建置完成自動切 Preview",
  autoPreviewHint: "完成後若在 Code／Assets 會切回 Preview",
  comfortable: "舒適",
  compact: "緊湊",
  narrow: "窄 · 280px",
  defaultW: "預設 · 340px",
  wide: "寬 · 420px",
};

const EN: Copy = {
  newProject: "New project",
  projects: "Projects",
  allProjects: "All",
  allProjectsTitle: "All projects",
  allProjectsHint: "Secondary overview · Home chat remains the default entry",
  noProjects: "No projects yet · start with New project",
  noProjectsRail: "No projects yet · use New project above",
  settings: "Settings",
  preferences: "Preferences",
  appearance: "Appearance",
  signOut: "Sign out",
  displayName: "Display name",
  account: "Account",
  language: "Language",
  dangerZone: "Danger zone",
  dangerHint: "Delete all projects under this account. Requires confirmation and cannot be undone.",
  clearAll: "Clear all projects…",
  cancel: "Cancel",
  save: "Save",
  done: "Done",
  theme: "Theme",
  density: "Density",
  chatWidth: "Chat panel default width",
  homeTagline: "Describe an app to build — or pick a starter. The team decides when a message is an idea.",
  homePlaceholder: "Ask the team to bring your idea to life",
  enterHint: "Enter to send · creates a project and opens workspace",
  creating: "Creating project…",
  creatingHint: "Handing your idea to the team",
  nextStep: "Next",
  expandSidebar: "Expand sidebar",
  collapseSidebar: "Collapse sidebar",
  rename: "Rename project",
  delete: "Delete",
  retry: "Retry",
  share: "Share",
  accountMenu: "Account menu",
  railDefault: "Workspace sidebar starts collapsed",
  railDefaultHint: "Workspace defaults to icon rail",
  enterToSend: "Enter to send",
  enterToSendHint: "Shift+Enter for newline",
  showChips: "Show suggestion chips",
  showChipsHint: "Show contextual suggestions by status",
  autoPreview: "Auto-switch to Preview after build",
  autoPreviewHint: "Jump to Preview when build is ready",
  comfortable: "Comfortable",
  compact: "Compact",
  narrow: "Narrow · 280px",
  defaultW: "Default · 340px",
  wide: "Wide · 420px",
};

export function shellCopy(lang: string): Copy {
  return lang === "en" ? EN : ZH;
}

export function applyDocumentLang(lang: string): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = lang === "en" ? "en" : "zh-Hant";
}
