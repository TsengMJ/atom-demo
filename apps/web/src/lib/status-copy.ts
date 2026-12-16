export type PlainStatus = {
  label: string;
  next: string;
  tone: "ready" | "awaiting" | "running" | "failed" | "draft" | "cancelled";
};

const ZH: Record<string, PlainStatus> = {
  ready: { label: "已完成", next: "在對話提出迭代，或改 Code 後 Save", tone: "ready" },
  awaiting_confirm: {
    label: "待你確認範圍",
    next: "回覆對齊問題，或在對話輸入「確認開始建置」",
    tone: "awaiting",
  },
  running: { label: "建置中", next: "請稍候 · 完成後 Preview 會出現", tone: "running" },
  failed: { label: "建置中斷", next: "點「接續建置」從現有程式碼繼續，不會重頭對齊", tone: "failed" },
  cancelled: { label: "已取消", next: "可 Retry 重新開始建置", tone: "cancelled" },
  draft: { label: "草稿", next: "確認構想後，團隊會開始對齊範圍", tone: "draft" },
};

const EN: Record<string, PlainStatus> = {
  ready: { label: "Ready", next: "Ask for an iteration, or edit Code then Save", tone: "ready" },
  awaiting_confirm: {
    label: "Awaiting your OK",
    next: "Reply to align scope, or type “confirm start build”",
    tone: "awaiting",
  },
  running: { label: "Building", next: "Hang tight · Preview appears when done", tone: "running" },
  failed: { label: "Build interrupted", next: "Use Resume build to continue from existing code", tone: "failed" },
  cancelled: { label: "Cancelled", next: "Retry to start the build again", tone: "cancelled" },
  draft: { label: "Draft", next: "Confirm the idea and the team will align scope", tone: "draft" },
};

export function plainStatus(status: string, lang: string = "zh-Hant"): PlainStatus {
  const s = (status || "draft").toLowerCase();
  const table = lang === "en" ? EN : ZH;
  if (s === "ready") return table.ready!;
  if (s === "awaiting_confirm") return table.awaiting_confirm!;
  if (s === "running" || s === "verifying" || s.startsWith("auto-retry")) return table.running!;
  if (s === "failed") return table.failed!;
  if (s === "cancelled") return table.cancelled!;
  return table.draft!;
}

export function statusDotClass(status: string): string {
  const t = plainStatus(status).tone;
  if (t === "ready") return "bg-green-500";
  if (t === "running") return "bg-blue-500";
  if (t === "awaiting") return "bg-amber-500";
  if (t === "failed" || t === "cancelled") return "bg-red-500";
  return "bg-neutral-300";
}
