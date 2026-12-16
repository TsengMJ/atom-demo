"use client";

export type SuggestChip = {
  id: string;
  label: string;
  /** Fill composer only */
  fill?: string;
  /** Trigger built-in action */
  action?: "confirm" | "retry";
};

export function chipsForStatus(
  status: string,
  clarifyReady: boolean,
  hasProductCode = false,
  lang: string = "zh-Hant"
): SuggestChip[] {
  const en = lang === "en";
  const s = (status || "draft").toLowerCase();
  if (s === "awaiting_confirm") {
    // Already have code (e.g. after hung implement) — prefer resume over re-scoping.
    if (hasProductCode) {
      return [
        {
          id: "resume-build",
          label: en ? "Resume from existing code" : "接續現有程式碼建置",
          // Direct resume — do not fill「確認開始建置」into the composer
          action: "retry",
        },
        {
          id: "align-skip",
          label: en ? "Skip advanced settings" : "先跳過進階設定",
          fill: en
            ? "Skip advanced settings and continue with the existing code"
            : "先跳過進階設定，用現有程式碼繼續",
        },
      ];
    }
    // Fill-only chips — user sends when ready. No one-click confirm action.
    const align: SuggestChip[] = [
      {
        id: "align-scope",
        label: en ? "MVP core flow first" : "先做 MVP 核心流程",
        fill: en
          ? "Ship the MVP core flow first; we can iterate on details later"
          : "先做 MVP 核心流程就好，細節之後再迭代",
      },
      {
        id: "align-users",
        label: en ? "Internal teammates only" : "主要給內部同事用",
        fill: en
          ? "Mainly for internal teammates — no public signup needed"
          : "主要給內部同事用，不需要公開註冊",
      },
      {
        id: "align-skip",
        label: en ? "Skip advanced settings" : "先跳過進階設定",
        fill: en ? "Skip advanced settings; defaults are fine" : "先跳過進階設定，用預設就好",
      },
    ];
    if (clarifyReady) {
      return [
        ...align,
        {
          id: "confirm-build",
          label: en ? "Confirm start build" : "確認開始建置",
          fill: en ? "confirm start build" : "確認開始建置",
        },
      ];
    }
    return align;
  }
  if (s === "ready") {
    return [
      {
        id: "iter-due",
        label: en ? "Add due dates & reminders" : "加上到期日與提醒",
        fill: en ? "Add due dates and reminders" : "加上到期日與提醒",
      },
      {
        id: "iter-json",
        label: en ? "Export JSON backup" : "匯出 JSON 備份",
        fill: en ? "Export a JSON backup" : "匯出 JSON 備份",
      },
      {
        id: "iter-mobile",
        label: en ? "Improve mobile layout" : "優化 Mobile 預覽排版",
        fill: en ? "Improve the mobile preview layout" : "優化 Mobile 預覽排版",
      },
    ];
  }
  if (s === "failed" || s === "cancelled") {
    return [
      { id: "retry", label: en ? "Resume build" : "接續建置", action: "retry" },
      {
        id: "explain",
        label: en ? "Explain the failure" : "說明失敗原因",
        fill: en
          ? "Please explain what likely failed and suggest next steps"
          : "請說明剛才失敗的可能原因，並建議下一步",
      },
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
          className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-700 hover:border-neutral-400 disabled:cursor-not-allowed disabled:opacity-50"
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
