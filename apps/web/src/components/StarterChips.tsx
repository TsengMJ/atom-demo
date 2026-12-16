"use client";

import type { StarterPrompt } from "@/lib/starters";

export function StarterChips({
  starters,
  selectedText,
  onSelect,
}: {
  starters: StarterPrompt[];
  selectedText?: string;
  onSelect: (fullText: string) => void;
}) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {starters.map((s) => {
        const active = Boolean(selectedText && selectedText.trim() === s.fullText.trim());
        return (
          <button
            key={s.id}
            type="button"
            aria-pressed={active}
            className={`rounded-full border px-3.5 py-2 text-sm shadow-sm ${
              active
                ? "border-neutral-900 bg-neutral-900 text-white"
                : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50"
            }`}
            onClick={() => onSelect(s.fullText)}
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
}
