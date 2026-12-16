# Implementation Plan: Atoms Demo（Cursor Harness / Relay）

**Branch**: `001-atoms-demo-harness` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-atoms-demo-harness/spec.md`，外加 create-plan 指示：Cursor 網路／掛起主動偵測自動重試；Hugging Face 供 Cursor 產生成像類 assets。

## Summary

打造 **Relay**：Atoms 風格工作區（對話多角色時間軸 + Preview／Code／Assets），外層 **harness** 編排構想→拆解確認→實現→優化，執行層以 Mac Mini 上 **Cursor Agent CLI（headless `-p --force`）** 非互動呼叫。生成專案可互動預覽並持久化；多專案儀表板為延展。架構硬性要求：**(1)** Cursor 呼叫的網路失敗／逾時／無心跳掛起必須由 runner **主動偵測並自動重試**；**(2)** 透過 **Hugging Face Inference** 暴露產圖工具給 Cursor／harness，補足 icon／logo 等媒體資產。服務部署於 Mac Mini，經 Cloudflare Tunnel 掛自有 domain 供遠端評測。本輪不做邀請碼、Publish 獨立 URL、stage rail。

## Technical Context

**Language/Version**: TypeScript 5.x / Node.js 22 LTS

**Primary Dependencies**: Next.js（App Router）+ React；SQLite（better-sqlite3 或 libsql）持久化；Zod 校驗；SSE／WebSocket 推送進度；Cursor Agent CLI（`agent -p --force`）；Hugging Face Inference API（text-to-image，預設模型 `black-forest-labs/FLUX.1-schnell`，`HF_IMAGE_MODEL` 可覆蓋）；cloudflared（營運）

**Storage**: SQLite（專案／Run／訊息／資產中繼資料）+ 本機檔案目錄（每專案 workspace 原始碼與 assets）

**Testing**: Vitest（單元／合約）；Playwright（主路徑 E2E：建專案→確認→預覽互動）；模擬 Cursor／HF 失敗的注入測試

**Target Platform**: macOS（Mac Mini）伺服器；訪客為現代桌面瀏覽器

**Project Type**: Web application（Relay 控制台 + 每專案沙盒預覽）

**Performance Goals**: UI 操作回饋 <100ms；進度事件延遲 <2s；Cursor 無心跳偵測閾值可配置（預設 90s）；自動重試 ≤3 次、指數退避

**Constraints**: 不自研 coding agent；金鑰僅伺服器環境變數；訪客 UI 灰白極簡；6–8h 可交付垂直切片（主路徑 > 完美）

**Scale/Scope**: 評測用少量並發（個位數專案／同時 1 個 Cursor Run 為預設佇列）；示範級 CRUD 應用生成

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

專案 constitution 仍為範本占位（未批准具體原則）。本計劃以 spec 為準，並採務實閘門：

- [x] 規格驅動：實作對齊 `spec.md` FR／US／SC
- [x] 可測試：主路徑與 Cursor retry／HF 失敗路徑有明確驗證方式
- [x] 簡單優先：單一 Node 進程 + SQLite + 本機 workspace；不做多租戶／K8s
- [x] 秘密不進前端／不進 git

**Post-design re-check**: 通過（見 research／data-model／contracts）。

## Project Structure

### Documentation (this feature)

```text
specs/001-atoms-demo-harness/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md
│   └── cursor-runner.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/web/                     # Next.js Relay UI + API routes
  app/                        # routes: dashboard, project workspace, API
  components/                 # chat timeline, preview, code, assets
  lib/                        # db, sse, validators
packages/harness/             # stage orchestration (plan→confirm→build→polish)
packages/cursor-runner/       # spawn agent CLI, heartbeat watchdog, retry
packages/asset-gen/           # Hugging Face image generation client + tool shim
packages/preview-host/        # serve/isolate generated app previews
data/                         # SQLite file (gitignored)
workspaces/                   # per-project source + assets (gitignored)
prototypes/                   # UX HTML prototypes (reference)
tests/
  unit/
  integration/
  e2e/
```

## Architecture Overview

```text
Browser (Relay)
    │  HTTPS (Cloudflare Tunnel)
    ▼
Next.js API + SSE
    │
    ├─ Harness Orchestrator ──► stages + artifacts + chat events (Mike/Alex personas)
    │         │
    │         ├─ Cursor Runner ──► `agent -p --force` in project workspace
    │         │       │              watchdog heartbeat / network / exit codes
    │         │       └─ auto-retry (backoff, max attempts, idempotent attempt id)
    │         │
    │         └─ Asset Gen tool ──► Hugging Face Inference ──► workspaces/{id}/assets/
    │
    └─ Preview Host ──► iframe Web/Mobile width ──► generated app (+ persisted app data)
```

### Cursor 主動偵測與重試（硬性）

| 訊號 | 偵測方式 | 動作 |
|------|----------|------|
| 網路／API 錯誤 | CLI stderr／非零 exit、連線錯誤字串 | 標記 `retryable` → 退避重試 |
| 逾時 | 單次 attempt wall-clock 上限 | kill 子行程 → 重試 |
| 無進度掛起 | 超過 `heartbeatTimeoutMs` 無 stdout／stream／檔案變更事件 | kill → 重試 |
| 崩潰 | 子行程 unexpected exit | 重試 |
| 耗盡 | `attempt >= maxAttempts` | Run=`failed`，UI 手動重試 |

重試必須：寫入 Attempt 紀錄、時間軸可見「自動重試 #n」、同一 logical Run／idempotency key、不重複開多個並行 Cursor 對同一專案（佇列）。

### Hugging Face Assets

- 伺服器端 `POST /api/projects/:id/assets/generate`（僅本機／runner 可呼）或 CLI shim：`relay-asset-gen --prompt "..." --out path`
- 預設模型：`black-forest-labs/FLUX.1-schnell`（env `HF_IMAGE_MODEL` 可覆蓋）
- Cursor 專案規則／prompt：需要 icon／logo／插圖時**必須**呼叫該工具，禁止用假外鏈或空圖冒充
- 結果入 `Assets` 實體 + 檔案；面板可篩選 Images；HF 失敗可略過非關鍵資產

### 新建專案啟動

- `POST /api/projects` 建立**空專案**（可無 idea）→ 前端進入工作區
- **首則** `POST /api/projects/:id/messages` 寫入構想並觸發首輪 Run（非建立時立即 enqueue）

## Phase guidance (implementation order)

1. 基礎：DB、專案 CRUD、workspace 目錄、SSE
2. Harness + Cursor Runner（含 watchdog／retry）+ 確認門檻
3. Preview 託管 + 持久化示範應用資料
4. Code 輕量編輯 Save→刷新；Assets 列表 + HF 產圖工具
5. 多專案儀表板、Share 連結、Tunnel 文件、筆試說明

## Complexity Tracking

| 複雜度 | 原因 | 為何必要 |
|--------|------|----------|
| 獨立 cursor-runner 套件 | 心跳／重試／殺程與 UI 解耦 | FR-009a 可靠性 |
| asset-gen + HF | Cursor 不擅產圖 | FR-009b |
| 每專案檔案 workspace | Preview／Code／Assets 真實產物 | FR-005／006 |
