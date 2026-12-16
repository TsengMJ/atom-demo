"use client";

import { useEffect, useState } from "react";
import type { ProjectTone } from "@/lib/project-meta";

const TONES: { tone: ProjectTone; label: string }[] = [
  { tone: 0, label: "藍" },
  { tone: 1, label: "粉" },
  { tone: 2, label: "琥珀" },
  { tone: 3, label: "青" },
  { tone: 4, label: "紫" },
  { tone: 5, label: "灰" },
  { tone: 6, label: "橘" },
  { tone: 7, label: "綠" },
  { tone: 8, label: "天空" },
  { tone: 9, label: "玫瑰" },
  { tone: 10, label: "檸檬" },
  { tone: 11, label: "靛" },
  { tone: 12, label: "珊瑚" },
  { tone: 13, label: "薄荷" },
  { tone: 14, label: "葡萄" },
  { tone: 15, label: "石板" },
];

export function ProjectMetaSheet({
  open,
  projectId,
  fallbackTitle,
  initialName,
  initialTone,
  onClose,
  onSave,
}: {
  open: boolean;
  projectId: string;
  fallbackTitle: string;
  initialName: string;
  initialTone: ProjectTone;
  onClose: () => void;
  onSave: (next: { displayName: string; tone: ProjectTone }) => void;
}) {
  const [name, setName] = useState(initialName);
  const [tone, setTone] = useState<ProjectTone>(initialTone);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setTone(initialTone);
  }, [open, initialName, initialTone, projectId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <button type="button" className="absolute inset-0 bg-black/50" aria-label="關閉" onClick={onClose} />
      <div className="relay-sheet relative z-10 w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl">
        <h2 className="text-base font-semibold text-neutral-900">專案設定</h2>
        <p className="mt-1 text-xs text-neutral-500">只影響側欄顯示名稱與顏色，不改原始構想。</p>

        <label className="mt-4 block text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
          顯示名稱
        </label>
        <input
          className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-400"
          value={name}
          placeholder={fallbackTitle || "Untitled"}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />

        <span className="mt-4 block text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
          側欄顏色
        </span>
        <div className="mt-2 grid grid-cols-8 gap-2">
          {TONES.map((t) => (
            <button
              key={t.tone}
              type="button"
              title={t.label}
              aria-label={t.label}
              aria-pressed={tone === t.tone}
              className={`relay-tone-swatch relay-rail-tone-${t.tone} h-8 w-8 justify-self-center rounded-full border-2 ${
                tone === t.tone ? "border-neutral-900" : "border-transparent"
              }`}
              onClick={() => setTone(t.tone)}
            />
          ))}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className="rounded-xl px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50"
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="button"
            className="rounded-xl bg-neutral-900 px-3 py-2 text-sm font-semibold text-white"
            onClick={() => onSave({ displayName: name.trim(), tone })}
          >
            儲存
          </button>
        </div>
      </div>
    </div>
  );
}
