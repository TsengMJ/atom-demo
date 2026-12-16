# Implementation Plan: Relay 002 — 對話優先空白態、構想意圖與 Higgsfield 活力

**Branch**: `002-chat-first-vitality` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-chat-first-vitality/spec.md`（create-plan：向上相容於已澄清之 002 spec）。

## Summary

在 001 已交付的 Relay harness 之上做產品迭代：**(1)** 空專案改為 ChatGPT 式整頁置中對話＋4 則可點建議（填入不送出）；**(2)** 移除「首則＝構想」，改由意圖判定決定是否更新 idea／觸發拆解；非構想以 Mike／Alex 引導回應；**(3)** 產圖主路徑改為 **Cursor × Higgsfield**（MCP／skill／CLI，以 Relay 實際 `agent -p` 路徑可驗證為就緒），HF 僅可作明確標示的開發後備；**(4)** 適合含圖的示範 Preview／Assets 有真實圖，且殼層空態有克制插畫。

## Technical Context

**Language/Version**: TypeScript 5.x / Node.js 22 LTS（沿用 001）

**Primary Dependencies**: Next.js App Router + React；既有 harness／cursor-runner；意圖判定模組（規則優先，模糊時可選輕量 LLM／啟發式）；Higgsfield（Cursor Marketplace MCP **或** `@higgsfield/cli` + skills，以 headless 路徑可跑為準）；靜態空態插畫資產

**Storage**: 既有 JSON／檔案 store（`data/`、`workspaces/`）擴充：意圖紀錄、Asset.source=`higgsfield`、產圖就緒旗標／自檢結果

**Testing**: Vitest（意圖分類、建議填入、非構想不觸發 Run）；合約測試（messages API 行為變更）；手動／腳本 quickstart：Higgsfield 就緒自檢、空白態走查、回歸主路徑

**Target Platform**: macOS（Mac Mini）伺服器；訪客現代桌面瀏覽器

**Project Type**: Web application（既有 monorepo 增量）

**Performance Goals**: 空白態首屏可互動 <1s；意圖判定（規則路徑）<200ms；非構想回應立即寫入時間軸；產圖不阻塞整輪建置（失敗可略過非關鍵圖）

**Constraints**: 不自研 coding agent；不暴露 Higgsfield／HF 機密於訪客 UI；灰白極簡 chrome＋克制插畫；正式 demo 不得以未標示 mock 冒充 Higgsfield 成功

**Scale/Scope**: 4 則固定 starter；意圖狀態機增量；產圖供應商切換與自檢文件；不重做多租戶／Publish

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution 仍為範本占位。務實閘門：

- [x] 規格驅動：對齊 002 FR／US／SC，不縮水 Higgsfield「Relay 路徑驗證」
- [x] 可測試：空白態、意圖、產圖就緒／失敗、回歸主路徑皆有驗證入口
- [x] 簡單優先：沿用 001 架構；意圖先規則後擴充；不新增多進程
- [x] 秘密不進前端／不進 git

**Post-design re-check**: 通過（見 research／data-model／contracts／quickstart）。

## Project Structure

### Documentation (this feature)

```text
specs/002-chat-first-vitality/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md
│   ├── intent.md
│   └── higgsfield-cursor.md
└── tasks.md
```

### Source Code (repository root — incremental)

```text
apps/web/
  app/projects/[id]/page.tsx     # 整頁置中空白態 ↔ 雙欄切換
  components/                    # StarterChips、EmptyHeroArt、非構想引導 UI
  lib/projects.ts                # 訊息路徑：意圖→對話或拆解
  lib/starters.ts                # 4 則固定建議文案
  lib/config.ts                  # 產圖供應商／就緒旗標（弱化 HF 主路徑宣告）
  public/empty/                  # 克制空態插畫（SVG／PNG）
packages/harness/
  src/intent.ts                  # Idea Intent 判定＋回應模板
packages/cursor-runner/          # prompt／環境：指示使用 Higgsfield；就緒探測鉤子
packages/asset-gen/              # HF 降為 optional fallback；新增 higgsfield 結果登錄輔助（若需）
README.md / docs/                # Higgsfield 安裝、自檢、未就緒行為
tests/unit/intent.test.ts
tests/integration/messages-intent.test.ts
```

## Architecture Overview

```text
Browser
  │
  ├─ Empty project (no user messages)
  │     → Full-bleed centered composer + 4 starters (fill only) + shell art
  │
  └─ Has messages / building
        → 001 dual pane (chat | Preview/Code/Assets)

POST /messages
  → persist user message
  → classify Idea Intent (non_idea | idea | ambiguous)
       ├─ non_idea  → Mike/Alex guide reply; NO decompose/run
       ├─ ambiguous → ask confirm / clarify; NO run until confirmed
       └─ idea      → update Project.idea → decompose → confirm gate → implement
                              │
                              └─ Cursor agent -p
                                    └─ Higgsfield (MCP/skill/CLI) → assets → Preview
```

### 產圖就緒（硬性）

- **就緒定義**：同一台執行 Relay／`agent -p` 的主機上，Higgsfield 已授權，且 **quickstart 自檢**能產出真實圖並寫入某專案 Assets。
- IDE Marketplace 授權 alone **不足**；若 headless 無法用 MCP，改以 CLI＋skills 作為 Relay 路徑（見 research）。
- 未就緒：UI／自檢顯示不可用；禁止未標示 mock 冒充成功。

## Complexity Tracking

| Violation | Why needed | Simpler alternative rejected because |
|-----------|------------|--------------------------------------|
| 保留 HF 程式碼路徑作後備 | 本機無 Higgsfield 時仍可開發 UI | 直接刪除 HF 會阻斷離線開發；但正式就緒標準仍只認 Higgsfield |
| 意圖先規則非全程 LLM | 延遲／成本／可測性 | 每則訊息都呼叫 Cursor 過重且難穩定測 |
