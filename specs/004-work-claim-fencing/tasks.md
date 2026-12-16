# Tasks: 工作搶佔與圍欄令牌（Work Claim + Fencing）

**Input**: Design documents from `/specs/004-work-claim-fencing/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: 納入 — plan／quickstart／SC 要求可驗證競態；採 TDD 先紅後綠。

**Organization**: 依 User Story 分階段；MVP = US1（互斥搶佔）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可並行（不同檔、無未完成依賴）
- **[Story]**: [US1]…[US5] 對應 spec user stories

## Phase 1: Setup

**Purpose**: 環境變數與測試骨架就位

- [x] T001 於 `.env.example` 新增 `RELAY_WORK_LEASE_MS`（可選）說明，對齊 research R5
- [x] T002 [P] 建立空測檔 `tests/unit/work-claim.test.ts`（先寫 describe 骨架，實作前可失敗）

---

## Phase 2: Foundational（阻塞所有 US）

**Purpose**: WorkItem／ClaimEvent 模型與 claim 核心 API；之後故事都依賴此層

**⚠️ CRITICAL**: 未完成前勿改 confirm／implement 行為

- [x] T003 於 `apps/web/src/lib/store.ts` 擴充 `DbFile`：`work_items`、`claim_events` 陣列與型別（對齊 data-model.md `WorkItem.*`、`ClaimEvent.*`）
- [x] T004 新增 `apps/web/src/lib/work-claim.ts`：實作 `claimImplement`／`assertFence`／`invalidateClaim`／`renewLease`／`expireStaleClaims`／`appendClaimEvent`（契約 contracts/work-claim.md；欄位 `WorkItem.section` 本輪僅 `"implement"`、`WorkItem.fence`、`WorkItem.lease_until`、`WorkItem.status`、`ClaimEvent.type`）
- [x] T005 [P] 單元測試：同專案雙重 claim → 一成一 busy（`tests/unit/work-claim.test.ts`）
- [x] T006 [P] 單元測試：assertFence 匹配／不匹配（`tests/unit/work-claim.test.ts`）

**Checkpoint**: claim 模組可獨立測通

---

## Phase 3: User Story 1 - 同一建置只會有一個有效執行者 (P1) 🎯 MVP

**Goal**: confirm／resume 經 durable claim；第二次明確 409 busy；移除對 `confirmLocks` 的依賴

**Independent Test**: 並行兩次 confirm → 一 200 一 409 busy；僅一次开工

### Tests

- [x] T007 [P] [US1] 單元／整合：雙重 `confirmRun` 僅一次 claim 成功（`tests/unit/work-claim.test.ts` 或專案既有 projects 測檔）

### Implementation

- [x] T008 [US1] 重構 `apps/web/src/lib/projects.ts` `confirmRun`：成功路徑呼叫 `claimImplement`（寫入 `WorkItem.run_id`／`claim_owner`）；失敗抛 `code: "busy"`；刪除或停用 `confirmLocks`
- [x] T009 [US1] 重構 `apps/web/src/lib/projects.ts` `resumeImplement`：同樣經 claim；進行中未過期 → busy
- [x] T010 [US1] 確認 `apps/web/src/app/api/projects/[id]/confirm/route.ts` 與 retry 路徑將 `busy` 映成 **409**（對齊 contracts/work-claim.md）
- [x] T011 [US1] 確保 `tryAcquireRunSlot` 與 claim 正交：slot 滿不留下半搶到的 `WorkItem.status=claimed`
- [x] T012 [US1] 確認 confirm／retry／cancel 路由仍經既有 `assertOwnerWrite`／專案存取（FR-011）；未授權不得 claim（檢視 `apps/web/src/app/api/projects/[id]/confirm/route.ts`、`retry/route.ts`、cancel 對應 route）

**Checkpoint**: US1 可獨立驗證（SC-001／SC-003）

---

## Phase 4: User Story 2 - 取消或接續後舊執行不可改寫 (P1)

**Goal**: invalidate＋終態／對外可見提交 assertFence；舊成功被拒

**Independent Test**: cancel／resume 後舊 fence 提交不得把專案變 ready

### Tests

- [x] T013 [P] [US2] 單元：invalidate 後 `assertFence` 失敗且記 `ClaimEvent.type=fence_rejected`（`tests/unit/work-claim.test.ts`）

### Implementation

- [x] T014 [US2] `cancelRun`／revise supersede／resume 開頭呼叫 `invalidateClaim`（`apps/web/src/lib/projects.ts`）
- [x] T015 [US2] `implementWithCursor` 終態路徑（succeeded／failed／ready／結案文案）以 `assertFence` 守護（FR-004 深度 B）；失敗則丟棄並 `appendClaimEvent`
- [x] T016 [US2] 進行中 steps／heartbeat：僅在 fence 仍有效時更新；失效後不改終態

**Checkpoint**: SC-002 可驗證

---

## Phase 5: User Story 3 - 自動重試與人工重試不互踩 (P1)

**Goal**: 同 fence 內 cursor-runner auto-retry；取消終止有效性；人工 retry 新 fence

**Independent Test**: mock 首次失敗可見自動重試且仍 busy；cancel 後舊 attempt 不可改終態；手動 retry 新 claim

### Implementation

- [x] T017 [US3] `implementWithCursor` 傳遞並在 attempt 邊界 `renewLease`；`WorkItem.attempt_no` 隨 attempt 更新且**不**升 `WorkItem.fence`（`apps/web/src/lib/projects.ts` + `work-claim.ts`）
- [x] T018 [US3] `retryFailed`／新 resume：先 expire／invalidate 舊 item 再 `claimImplement` 取得更高 fence（`apps/web/src/lib/projects.ts`）
- [x] T019 [US3] 取消後 abort＋invalidate：自動再試回報不得通過 `assertFence` 寫終態

**Checkpoint**: SC-005 自動重試提示仍在；與 US1／US2 不衝突

---

## Phase 6: User Story 4 - 崩潰失聯後可安全手動重試 (P2)

**Goal**: 租約過期 → 可重試；不自動开工；之後 retry 新 fence

**Independent Test**: 縮短 lease → 專案離開卡死 running → 一次 retry 可開工；expire 本身不呼叫 implement

### Tests

- [x] T020 [P] [US4] 單元：`expireStaleClaims` 標記 `WorkItem.status=expired`／`ClaimEvent.type=lease_expired` 且不自动开工（`tests/unit/work-claim.test.ts`）

### Implementation

- [x] T021 [US4] 實作並在 confirm／retry／messages 等昂貴路徑入口呼叫 `expireStaleClaims`（`apps/web/src/lib/work-claim.ts` + `projects.ts`）
- [x] T022 [US4] 過期後 Project／Run 進入可重試態（通常 `failed`）；`POST .../retry` 允許新 claim（`apps/web/src/app/api/projects/[id]/retry/route.ts` 行為對齊）
- [x] T023 [US4] 設定預設租約與 `RELAY_WORK_LEASE_MS` 讀取（`apps/web/src/lib/config.ts`）

**Checkpoint**: SC-004

---

## Phase 7: User Story 5 - 系統側稽核 (P3)

**Goal**: claim_events 可查；訪客時間軸無技術搶佔流

**Independent Test**: 競態後 `relay.json` 可見事件；UI 僅白話 busy／狀態

### Implementation

- [x] T024 [P] [US5] 確保所有 claim／busy／invalidate／expire／fence_rejected 寫入 `ClaimEvent`（`apps/web/src/lib/work-claim.ts`）
- [x] T025 [US5] 檢查 SSE／insertMessage：不把令牌／搶佔技術事件當訪客時間軸主內容；忙碌維持 API／白話（`apps/web/src/lib/projects.ts`、必要時 shell-copy）
- [x] T026 [US5] 自測筆記或 quickstart 勾選：5 分鐘內能從 `claim_events` 判定持有者／拒絕原因（更新 `specs/004-work-claim-fencing/quickstart.md` 若需補步驟）

**Checkpoint**: SC-006

---

## Phase 8: Polish

- [x] T027 移除殘留 `confirmLocks` 與死碼；確認無雙重互斥邏輯衝突（`apps/web/src/lib/projects.ts`）
- [x] T028 [P] 跑 `specs/004-work-claim-fencing/quickstart.md` 驗證清單並修回歸
- [x] T029 [P] 確認 FR-012：無第二 section 搶佔實作誤入

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 → Phase 2（阻塞）→ US1 → US2 → US3 → US4 → US5 → Polish
- US2／US3 強依賴 US1 的 confirm 接線；US4 依賴 claim＋expire；US5 可與 US4 後期並行（事件點已在 foundational）

### User Story Dependencies

- **US1**: Foundational 後即可；MVP
- **US2**: 依賴 US1 的 implement 接線
- **US3**: 依賴 US1＋US2 的 fence 路徑
- **US4**: 依賴 Foundational expire API＋US1 retry 路徑
- **US5**: 依賴事件寫入點齊備（T004 起）

### Parallel Opportunities

- T005／T006；T007／T013／T020 測試可並行撰寫
- T024 與 T023 後期可並行
- T028／T029 可並行

### Parallel Example: Foundational tests

```bash
# T005 + T006 可同時編輯 tests/unit/work-claim.test.ts 不同 case
```

---

## Implementation Strategy

1. **MVP**: Phase 1–3（模型＋claim＋confirm busy）→ 驗證雙重 confirm
2. **正確性**: US2 fence 終態 → 再 US3 retry 分層
3. **可靠性**: US4 租約
4. **可觀測**: US5 稽核
5. **Polish**: 清 confirmLocks＋quickstart

## Task Summary

| 範圍 | 任務 |
|------|------|
| Setup | T001–T002 |
| Foundational | T003–T006 |
| US1 | T007–T012 |
| US2 | T013–T016 |
| US3 | T017–T019 |
| US4 | T020–T023 |
| US5 | T024–T026 |
| Polish | T027–T029 |
| **Total** | **29** |
