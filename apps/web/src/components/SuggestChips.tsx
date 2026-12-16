"use client";

export type SuggestChip = {
  id: string;
  label: string;
  /** Fill composer only */
  fill?: string;
  /** Trigger built-in action */
  action?: "confirm" | "retry";
};

export function chipsForStatus(status: string, clarifyReady: boolean): SuggestChip[] {
  const s = (status || "draft").toLowerCase();
  if (s === "awaiting_confirm") {
    const align: SuggestChip[] = [
      { id: "align-scope", label: "先做 MVP 核心流程", fill: "先做 MVP 核心流程就好，細節之後再迭代" },
      { id: "align-users", label: "主要給內部同事用", fill: "主要給內部同事用，不需要公開註冊" },
      { id: "align-skip", label: "先跳過進階設定", fill: "先跳過進階設定，用預設就好" },
    ];
    if (clarifyReady) {
      return [...align, { id: "confirm-build", label: "確認開始建置", action: "confirm" }];
    }
    return align;
  }
  if (s === "ready") {
    return [
      { id: "iter-due", label: "加上到期日與提醒", fill: "加上到期日與提醒" },
      { id: "iter-json", label: "匯出 JSON 備份", fill: "匯出 JSON 備份" },
      { id: "iter-mobile", label: "優化 Mobile 預覽排版", fill: "優化 Mobile 預覽排版" },
    ];
  }
  if (s === "failed" || s === "cancelled") {
    return [
      { id: "retry", label: "Retry 重試", action: "retry" },
      { id: "simplify", label: "簡化範圍再試", fill: "請簡化範圍後再試一次建置" },
      { id: "explain", label: "說明失敗原因", fill: "請說明剛才失敗的可能原因，並建議下一步" },
    ];
  }
  return [];
}

export function SuggestChips({
  chips,
  onFill,
  onAction,
  disabled = false,
}: {
  chips: SuggestChip[];
  onFill: (text: string) => void;
  onAction: (action: "confirm" | "retry") => void;
  disabled?: boolean;
}) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-2 px-3 pb-2">
      {chips.map((c) => (
        <button
          key={c.id}
          type="button"
          disabled={disabled}
          className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-700 hover:border-neutral-300 disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => {
            if (disabled) return;
            if (c.action) onAction(c.action);
            else if (c.fill) onFill(c.fill);
          }}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}
