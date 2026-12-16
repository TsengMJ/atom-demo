# Implementation Plan: 進行中軟轉向（Soft Steer Chat）

**Branch**: `005-soft-steer-chat` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-soft-steer-chat/spec.md`（含 Clarifications：軟 Steer、窄範圍、confirm busy 不變）。

## Summary

在保留「對齊 → 確認 → 建置 → 預覽」的前提下，把進行中再送的**對話跟進**從 busy 拒絕／並行亂開，改為：**立刻入時間軸 → 入隊 → 當前 Cursor CLI 回合結束後以同一 `cursor_chat_id` `--resume` 合併接續**。每專案同時僅一個 active Cursor turn（單飛）。確認開工／接續仍走 004 claim／busy，不排隊第二次建置。

## Technical Context

**Language/Version**: TypeScript 5.x / Node.js 22（沿用 monorepo）

**Primary Dependencies**: Next.js App Router（`apps/web`）；`packages/cursor-runner`（`executeCursorCliAttempt`／`--resume`）；既有 SSE／store

**Storage**: `data/relay.json` via `withDb` — 新增 `steer_queue[]`；沿用 `Project.cursor_chat_id`、`chat_messages`

**Testing**: Vitest（enqueue 不 busy、單飛、cancel discard、drain 合併）；mock Cursor 回歸主路徑；quickstart 手測真實 resume 可選

**Target Platform**: 與 Relay 相同（本機／Mac Mini）

**Project Type**: 既有 Web harness 行為強化（非新服務）

**Performance Goals**: 跟進 API 與現有 messages 同量級（同步入隊）；drain 為回合結束後一次 resume，不在熱路徑阻塞訪客送出

**Constraints**: 不中斷當前 agent process；不引入 mid-run CLI API；不放寬雙重 confirm；不把佇列／fence 術語灌進訪客主文案；窄範圍不拆確認門檻

**Scale/Scope**: Demo 單機；每專案一 active turn＋一條 steer 佇列

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

專案 constitution 仍為範本占位。務實閘門：

- [x] 規格驅動：對齊 FR-001–011、US1–4、SC-001–005 與 Clarifications
- [x] 可測試：busy 不再擋跟進、單飛、cancel discard、confirm 仍 busy 有單元／quickstart
- [x] 簡單優先：沿用既有 session 綁定＋queue／drain；不自研 coding agent、不開多 session 合併
- [x] 秘密不進前端
- [x] 權限沿用 `assertOwnerWrite`

**Post-design re-check**: 通過（見 research／data-model／contracts）。

## Project Structure

### Documentation (this feature)

```text
specs/005-soft-steer-chat/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── soft-steer.md
└── tasks.md              # /speckit-tasks — 本命令不產生
```

### Source Code (touched)

```text
apps/web/src/lib/
  store.ts                 # SteerQueueItem 持久化欄位
  soft-steer.ts            # NEW: begin/end turn, enqueue, drain
  projects.ts              # postMessage 分支；run* 包 turn；cancel 清佇列
  cursor-session.ts        # 沿用 writeRelayAgentContext／resume／rotate
apps/web/src/app/api/projects/[id]/messages/route.ts  # 回傳 steered（錯誤碼語意）
apps/web/src/app/projects/[id]/page.tsx               # steered 不 alert；可送跟進
packages/cursor-runner/    # 原則不變；仍一 spawn 一輪
tests/unit/
  soft-steer.test.ts       # NEW
```

## Architecture Overview

```text
POST /messages (owner)
        │
        ├─ ActiveCursorTurn? ──yes──► insert user msg + enqueue SteerQueueItem
        │                              return 200 { steered, queued }
        │                              (no second spawn)
        │
        └─ idle ──► 既有 intent / awaiting_confirm / beginIdeaRun …

Cursor turn (intent|clarify|implement|…)
        │  beginCursorTurn (單飛)
        │  runProjectCursorAttempt(--resume cursor_chat_id)
        ▼
endCursorTurn
        │
        ├─ cancel/supersede? ──► discard bound queue items; no drain
        │
        └─ pending items? ──yes──► merge texts → steer prompt
                                   beginCursorTurn(steer_drain)
                                   --resume same chatId
                                   mark items done + 白話接續訊息
```

### 對齊 Clarifications

| 決策 | 實作落點 |
|------|----------|
| 軟 Steer（不中斷） | enqueue；不 abort active child |
| 窄範圍 | 不改確認門檻／主路徑 stage 編排 |
| 確認仍 busy | confirm／claim 路徑不呼叫 enqueue-as-start |
| 同一對話脈絡 | 強制 `--resume` `cursor_chat_id`；死 session 才 rotate |
| 多則不丟 | drain 合併全部 pending |

## Complexity Tracking

| 決策 | 為何必要 | 較簡替代為何不足 |
|------|----------|------------------|
| 顯式 ActiveCursorTurn＋單飛 | 修掉 intent／clarify 並行互搶 | 只查 run.status 漏掉 async classify |
| 持久化 steer_queue | 長建置＋重啟仍能接續 | 純 memory 丟佇列 |
| Drain 合併一則 resume | 降低連續 spawn／競態 | 逐則 resume 延遲疊加且更易重入 |

## Phase 0 / Phase 1 Outputs

- [research.md](./research.md) — CLI 限制、單飛範圍、與 004 分界
- [data-model.md](./data-model.md) — SteerQueueItem／ActiveCursorTurn／message activity
- [contracts/soft-steer.md](./contracts/soft-steer.md) — messages 200 steered vs confirm 409
- [quickstart.md](./quickstart.md) — 五則驗證場景

## Next

執行 `/speckit-tasks`（或專案 skill `speckit-tasks`）產生 `tasks.md` 後再 implement。
