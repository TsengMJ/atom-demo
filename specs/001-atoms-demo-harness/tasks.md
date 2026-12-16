# Tasks: Atoms Demo（Cursor Harness / Relay）

**Input**: Design documents from `/specs/001-atoms-demo-harness/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: 含關鍵可靠性測試（Cursor retry／心跳）；E2E 主路徑建議實作時段允許再補。

**Organization**: 依 user story 分階段；路徑對齊 `plan.md`（`apps/web`, `packages/*`）。

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 倉庫與工具鏈初始化

- [x] T001 依 `plan.md` 建立目錄：`apps/web/`, `packages/harness/`, `packages/cursor-runner/`, `packages/asset-gen/`, `packages/preview-host/`, `data/`, `workspaces/`, `tests/`
- [x] T002 初始化 pnpm workspace + TypeScript；`apps/web` 建立 Next.js App Router 專案
- [x] T003 [P] 設定 ESLint／Prettier、`.env.example`（`CURSOR_API_KEY`, `HF_TOKEN`, `HF_IMAGE_MODEL=black-forest-labs/FLUX.1-schnell`, heartbeat／retry 參數）、`.gitignore`（`data/`, `workspaces/`, `.env`）

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 所有故事共用的 DB、API 骨架、runner／asset 基礎設施

**⚠️ CRITICAL**: 完成前不可開始各 US UI 串接

- [x] T004 實作 SQLite schema／migration，涵蓋 `data-model.md`：Project, Run, StageEvent, ChatMessage, Attempt, Artifact, Asset, PreviewAppData（`apps/web/lib/db/`）
- [x] T005 [P] 實作環境設定載入與秘密隔離（僅伺服器讀取金鑰）於 `apps/web/lib/config.ts`
- [x] T006 [P] 實作 SSE 事件匯流排骨架 `apps/web/lib/sse.ts`（事件型別對齊 `contracts/http-api.md`）
- [x] T007 實作 `packages/cursor-runner`：spawn `agent -p --force`、stdout／stream／fs 心跳、hard timeout、kill、ErrorClass 分類（對齊 `contracts/cursor-runner.md`）
- [x] T008 在 cursor-runner 實作 **自動重試**（maxAttempts、backoff、Attempt 序號、禁止並行 Attempt）並對外 `runWithRetry`
- [x] T009 [P] 單元測試：心跳超時→kill→retryable；網路錯誤重試；耗盡→failed_final（`tests/unit/cursor-runner-retry.test.ts`）
- [x] T010 [P] 實作 `packages/asset-gen`：Hugging Face Inference 產圖（預設模型 `black-forest-labs/FLUX.1-schnell`，`HF_IMAGE_MODEL` 可覆蓋）、寫檔、錯誤映射（`packages/asset-gen/src/index.ts`）
- [x] T011 [P] CLI shim `relay-asset-gen` 供 Cursor 呼叫（`packages/asset-gen/bin/cli.ts`）
- [x] T012 實作 `packages/harness` 階段狀態機：clarify→decompose→**confirm gate**→implement→polish；寫入 StageEvent／ChatMessage（Mike／Alex persona）
- [x] T013 實作 workspace 目錄建立與基本檔案工具（`packages/harness/src/workspace.ts`）
- [x] T014 API 路由骨架掛載：`apps/web/app/api/projects/...` 依 `contracts/http-api.md`（可先 stub）

**Checkpoint**: Runner 可對假 workspace 跑通「失敗→自動重試」；HF 可在有 token 時產一張測試圖

---

## Phase 3: User Story 1 — 從構想到可互動預覽 (P1) 🎯 MVP

**Goal**: 無邀請碼進站 → 構想 → 拆解確認 → Cursor 實現（含自動重試）→ Preview 可互動

**Independent Test**: quickstart V1

- [x] T015 [US1] `POST/GET /api/projects`：建立**空**專案（不 enqueue）；`POST .../messages` 首則構想驗證長度、寫入 Project.idea／ChatMessage 並觸發首輪 Run
- [x] T016 [US1] `POST .../confirm`、Run 建立與 idempotencyKey 去重（Run.idempotencyKey）
- [x] T017 [US1] Harness 串接 cursor-runner：implement 階段 prompt 含專案規則與 **必須呼叫 asset-gen 產 icon／logo** 的指示
- [x] T018 [US1] SSE `GET .../events` 推送 stage／activity／attempt（含自動重試可見）
- [x] T019 [US1] 灰白極簡工作區 UI：左對話時間軸（Mike／Alex、Processed steps、動作卡）、確認 modal、頂部 status pill（無 stage rail）（`apps/web/components/chat/*`, `apps/web/app/projects/[id]/page.tsx`）
- [x] T020 [US1] Preview 面板 Web／Mobile 寬度 + iframe 接 `packages/preview-host`（`apps/web/components/preview/*`）
- [x] T021 [US1] 生成應用最小可互動範本掛載與 `/preview/:projectId` 路由
- [x] T022 [US1] 失敗／取消 API 與 UI 入口（保留上次成功預覽）

**Checkpoint**: 主路徑可演示；斷網模擬可見自動重試

---

## Phase 4: User Story 2 — 資料持久化與重新進入 (P1)

**Goal**: 專案狀態與 Preview 業務資料重開仍在

**Independent Test**: 建資料→重整→仍在

- [x] T023 [US2] PreviewAppData 讀寫 API／儲存（`PreviewAppData.payloadJson`）
- [x] T024 [US2] 生成應用改為透過 API 或嵌入 store 持久化待辦等資料
- [x] T025 [US2] 專案重新載入還原訊息、最新 Run、預覽資料

---

## Phase 5: User Story 3 — 追加迭代與可觀測性 (P1)

**Goal**: 追加變更再跑 harness；佇列／進行中行為明確

**Independent Test**: 首版後送變更→預覽更新

- [x] T026 [US3] iterate 觸發新 Run（trigger=`iterate`）與建議 chips UI
- [x] T027 [US3] 進行中再送訊息：佇列或明確拒絕（對齊 FR-010）
- [x] T028 [US3] 活動卡展開／動作卡（讀檔、終端、寫產物）由 runner／harness 事件映射

---

## Phase 6: User Story 6 — Preview／Code／Assets 主面板 (P1)

**Goal**: 三面板切換；Code 可保存並自動刷新 Preview；Assets 可篩選；HF 產圖入庫

**Independent Test**: quickstart V3／V4

- [x] T029 [US6] Code 檔案樹＋讀寫 API（`GET/PUT .../files`）與輕量編輯器 UI
- [x] T030 [US6] Save 成功後發 `preview` SSE 並自動刷新 iframe（FR-005a）
- [x] T031 [US6] Assets 列表 API＋All／Images／Video／Audio 篩選 UI（上傳／播放非必做）
- [x] T032 [US6] `POST .../assets/generate` 串 asset-gen；Cursor 工具路徑文件化於 `workspaces` 規則（`.cursor/rules` 或 `AGENTS.md`）
- [x] T033 [US6] Asset 實體寫入（`Asset.source=huggingface` 等，對齊 data-model Asset.*）

---

## Phase 7: User Story 4 — 遠端 domain／Share (P1)

**Goal**: Share 連結；Tunnel 文件；HTTPS 遠端可測

**Independent Test**: quickstart V6

- [x] T034 [US4] ShareToken 生成與 `GET /api/share/:token`；UI 僅 Share（無 Publish）
- [x] T035 [US4] 撰寫 Cloudflare Tunnel／DNS 操作說明於 `docs/deploy-tunnel.md`
- [x] T036 [US4] 生產啟動腳本（Next + 可選 PM2）於 `scripts/start-relay.sh`

---

## Phase 8: User Story 5 — 失敗／取消／重試 (P2)

**Goal**: 手動重試、取消、冪等、執行層不可用提示

**Independent Test**: 失敗後手動 Retry；取消保留預覽

- [x] T037 [US5] `POST .../runs/:runId/retry` 與 UI
- [x] T038 [US5] `POST .../cancel` 殺 Cursor 子行程並更新 Run
- [x] T039 [US5] CURSOR_API_KEY 缺失／CLI 不存在時的明確錯誤（不假裝成功）

---

## Phase 9: User Story 7 — 多專案儀表板 (P2)

**Goal**: 列表／新建／切換

**Independent Test**: quickstart V5

- [x] T040 [US7] Projects 儀表板頁（灰白極簡，對齊 prototype v4）`apps/web/app/page.tsx`
- [x] T041 [US7] 新建直進工作區；切換不串資料驗證

---

## Phase 10: User Story 8 — 專案隔離與安全 (P2)

**Goal**: 專案隔離；UI 無秘密

**Independent Test**: 兩專案互不可讀；回應無金鑰

- [x] T042 [US8] 所有檔案／預覽路徑校驗不得逃逸 workspace
- [x] T043 [US8] 稽核日誌（Attempt／Run）寫入但不回傳秘密欄位

---

## Phase 11: User Story 9 — 筆試交付物 (P3)

**Goal**: README／完成度說明

- [x] T044 [US9] 根目錄 `README.md`：連結、做了／沒做、harness＋Cursor＋HF＋retry 說明
- [x] T045 [US9] 對照 quickstart.md 跑通 V1–V6 檢查清單並記錄於 `docs/validation-notes.md`

---

## Phase 12: Polish & Cross-Cutting

- [x] T046 [P] 對齊 UX prototype v4 細節（composer、活動卡密度）
- [x] T047 清理 stub；限制同時僅一 Cursor Run（全域佇列）
- [x] T048 跑 `tests/unit/cursor-runner-retry.test.ts` 與手測 HF／Tunnel

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 → Phase 2（blocks all）→ US1(P1) → US2/US3/US6（可部分並行）→ US4 → US5/US7/US8 → US9 → Polish

### User Story Dependencies

- **US1**: 僅依賴 Foundational（含 runner retry + asset-gen）
- **US2**: 依賴 US1 Preview 存在
- **US3**: 依賴 US1 harness
- **US6**: 依賴 US1 workspace；與 US2 可並行部分
- **US4**: 依賴 US1 可分享專案
- **US5**: 依賴 runner／harness
- **US7**: 依賴 Project API
- **US8**: 貫穿；檔案校驗在 US6 前最好完成基礎
- **US9**: 最後

### Parallel Opportunities

- T003／T005／T006／T010／T011 可並行
- T009 與 T010 可並行
- US7 儀表板與 US6 面板在 API 就緒後可並行

---

## Parallel Example: Foundational reliability

```bash
# 並行：
Task: T009 unit tests cursor-runner-retry
Task: T010 asset-gen HF client
Task: T011 relay-asset-gen CLI
```

---

## Implementation Strategy

### MVP First

1. Phase 1–2  
2. US1（含自動重試可見）  
3. STOP：演示構想→Preview  

### Incremental

US2 持久化 → US6 Code/Assets/HF → US3 迭代 → US4 遠端 → US7 儀表板 → US5／US8 硬化 → US9 文件

---

## Notes

- 約束欄位實作任務已引用：`Project.*`, `Run.idempotencyKey`, `Attempt.*`, `Asset.source`, `PreviewAppData.payloadJson`
- 本輪不做：邀請碼、Publish、stage rail、Assets 上傳／播放必做
