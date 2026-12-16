export type PlainStatus = {
  label: string;
  next: string;
  tone: "ready" | "awaiting" | "running" | "failed" | "draft" | "cancelled";
};

export function plainStatus(status: string): PlainStatus {
  const s = (status || "draft").toLowerCase();
  if (s === "ready") {
    return { label: "已完成", next: "在對話提出迭代，或改 Code 後 Save", tone: "ready" };
  }
  if (s === "awaiting_confirm") {
    return { label: "待你確認範圍", next: "回覆對齊問題，或點「確認開始建置」", tone: "awaiting" };
  }
  if (s === "running" || s === "verifying" || s.startsWith("auto-retry")) {
    return { label: "建置中", next: "請稍候 · 完成後 Preview 會出現", tone: "running" };
  }
  if (s === "failed") {
    return { label: "建置失敗", next: "點 Retry 重試，或在對話說明要怎麼修", tone: "failed" };
  }
  if (s === "cancelled") {
    return { label: "已取消", next: "可 Retry 重新開始建置", tone: "cancelled" };
  }
  return { label: "草稿", next: "確認構想後，團隊會開始對齊範圍", tone: "draft" };
}

export function statusDotClass(status: string): string {
  const t = plainStatus(status).tone;
  if (t === "ready") return "bg-green-500";
  if (t === "running") return "bg-blue-500";
  if (t === "awaiting") return "bg-amber-500";
  if (t === "failed" || t === "cancelled") return "bg-red-500";
  return "bg-neutral-300";
}
