"use client";

import { useEffect, useState } from "react";
import type { ShellPreferences, ShellTheme } from "@/lib/shell-prefs";
import { shellCopy } from "@/lib/shell-copy";

export function SettingsSheet({
  initialPage,
  prefs,
  accountLabel,
  onClose,
  onChange,
  onSave,
}: {
  initialPage: "settings" | "prefs" | "appearance";
  prefs: ShellPreferences;
  accountLabel: string;
  onClose: () => void;
  /** Live apply + persist (theme / lang / toggles etc.) */
  onChange: (prefs: ShellPreferences) => void;
  /** Final save (display name + close) */
  onSave: (prefs: ShellPreferences) => void;
}) {
  const [page, setPage] = useState(initialPage);
  const [draft, setDraft] = useState<ShellPreferences>(() => ({
    ...prefs,
    collapse: { ...prefs.collapse },
    panels: { ...prefs.panels },
  }));

  useEffect(() => {
    setDraft({
      ...prefs,
      collapse: { ...prefs.collapse },
      panels: { ...prefs.panels },
    });
  }, [prefs]);

  const t = shellCopy(draft.lang);
  const titles = { settings: t.settings, prefs: t.preferences, appearance: t.appearance };

  function applyLive(patch: Partial<ShellPreferences>) {
    const next: ShellPreferences = {
      ...draft,
      ...patch,
      collapse: { ...draft.collapse, ...(patch.collapse || {}) },
      panels: { ...(patch.panels || draft.panels) },
    };
    if (typeof patch.railDefault === "boolean") {
      next.railDefault = patch.railDefault;
      next.collapse = { ...next.collapse, ws: patch.railDefault };
    }
    setDraft(next);
    onChange(next);
  }

  function patchLocal(patch: Partial<ShellPreferences>) {
    setDraft((d) => ({
      ...d,
      ...patch,
      collapse: { ...d.collapse, ...(patch.collapse || {}) },
      panels: { ...(patch.panels || d.panels) },
    }));
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-5" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="relay-sheet flex max-h-[min(560px,90vh)] w-full max-w-[440px] flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-neutral-200 px-4 py-3">
          <h2 className="flex-1 text-base font-bold text-neutral-900">{titles[page]}</h2>
          <button type="button" className="grid h-8 w-8 place-items-center rounded-lg text-neutral-500 hover:bg-neutral-100" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="flex gap-1 border-b border-neutral-200 bg-neutral-50 px-3 py-2">
          {(["settings", "prefs", "appearance"] as const).map((p) => (
            <button
              key={p}
              type="button"
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${page === p ? "bg-neutral-900 text-white" : "text-neutral-500"}`}
              onClick={() => setPage(p)}
            >
              {titles[p]}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-auto px-4 py-4 text-sm">
          {page === "settings" && (
            <div className="space-y-4">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-neutral-500">{t.displayName}</span>
                <input
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-neutral-900 outline-none focus:border-neutral-400"
                  maxLength={40}
                  value={draft.displayName}
                  onChange={(e) => patchLocal({ displayName: e.target.value })}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-neutral-500">{t.account}</span>
                <input className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-neutral-500" value={accountLabel || "—"} disabled />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-neutral-500">{t.language}</span>
                <select
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-neutral-900"
                  value={draft.lang}
                  onChange={(e) => applyLive({ lang: e.target.value })}
                >
                  <option value="zh-Hant">繁體中文</option>
                  <option value="en">English</option>
                </select>
              </label>
            </div>
          )}
          {page === "prefs" && (
            <div className="space-y-4">
              {(
                [
                  ["railDefault", t.railDefault, t.railDefaultHint],
                  ["enterToSend", t.enterToSend, t.enterToSendHint],
                  ["showChips", t.showChips, t.showChipsHint],
                  ["autoPreview", t.autoPreview, t.autoPreviewHint],
                ] as const
              ).map(([key, title, hint]) => (
                <div key={key} className="flex items-center justify-between gap-3">
                  <div>
                    <strong className="block text-[13.5px] font-semibold text-neutral-900">{title}</strong>
                    <span className="text-xs text-neutral-500">{hint}</span>
                  </div>
                  <button
                    type="button"
                    aria-pressed={Boolean(draft[key])}
                    className={`relay-toggle relative h-6 w-10 shrink-0 rounded-full transition ${draft[key] ? "relay-toggle-on bg-neutral-900" : "bg-neutral-300"}`}
                    onClick={() => applyLive({ [key]: !draft[key] } as Partial<ShellPreferences>)}
                  >
                    <i className={`relay-toggle-knob absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow transition ${draft[key] ? "left-[19px]" : "left-0.5"}`} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {page === "appearance" && (
            <div className="space-y-4">
              <div>
                <span className="mb-2 block text-xs font-semibold text-neutral-500">{t.theme}</span>
                <div className="flex overflow-hidden rounded-xl border border-neutral-200">
                  {(["light", "dark", "system"] as ShellTheme[]).map((theme) => (
                    <button
                      key={theme}
                      type="button"
                      className={`flex-1 px-2 py-2 text-xs font-semibold ${draft.theme === theme ? "bg-neutral-900 text-white" : "text-neutral-500"}`}
                      onClick={() => applyLive({ theme })}
                    >
                      {draft.lang === "en"
                        ? theme === "light"
                          ? "Light"
                          : theme === "dark"
                            ? "Dark"
                            : "System"
                        : theme === "light"
                          ? "淺色"
                          : theme === "dark"
                            ? "深色"
                            : "跟隨系統"}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="mb-2 block text-xs font-semibold text-neutral-500">{t.density}</span>
                <div className="flex overflow-hidden rounded-xl border border-neutral-200">
                  {(["comfy", "compact"] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={`flex-1 px-2 py-2 text-xs font-semibold capitalize ${draft.density === d ? "bg-neutral-900 text-white" : "text-neutral-500"}`}
                      onClick={() => applyLive({ density: d })}
                    >
                      {d === "comfy" ? t.comfortable : t.compact}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-neutral-500">{t.chatWidth}</span>
                <select
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-neutral-900"
                  value={String(draft.chatWidth)}
                  onChange={(e) => applyLive({ chatWidth: Number(e.target.value) })}
                >
                  <option value="280">{t.narrow}</option>
                  <option value="340">{t.defaultW}</option>
                  <option value="420">{t.wide}</option>
                </select>
              </label>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-4 py-3">
          <button type="button" className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-semibold text-neutral-700" onClick={onClose}>
            {t.cancel}
          </button>
          <button
            type="button"
            className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white"
            onClick={() => {
              const next = {
                ...draft,
                collapse: {
                  ...draft.collapse,
                  ws: draft.railDefault,
                },
              };
              onSave(next);
            }}
          >
            {t.done}
          </button>
        </div>
      </div>
    </div>
  );
}
