# Tasks: 進行中軟轉向（Soft Steer Chat）

**Input**: Design documents from `/specs/005-soft-steer-chat/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: 納入 — plan／quickstart／SC 要求可驗證；單元測 enqueue／單飛／cancel discard／confirm 仍 busy。

**Organization**: 依 User Story 分階段；MVP = US1（建置中軟 Steer）。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可並行（不同檔、無未完成依賴）
- **[Story]**: [US1]…[US4] 對應 spec user stories

## Phase 1: Setup

**Purpose**: 測試骨架就位

- [x] T001 [P] 建立測檔骨架 `tests/unit/soft-steer.test.ts`（describe 區塊對齊 quickstart 場景）

---

## Phase 2: Foundational（阻塞所有 US）

**Purpose**: SteerQueueItem 模型、turn 單飛、enqueue／drain 核心；之後故事都依賴此層

**⚠️ CRITICAL**: 未完成前勿改 `postMessage` 對外語意

- [x] T002 於 `apps/web/src/lib/store.ts` 擴充 `DbFile`：`steer_queue` 陣列與型別（對齊 data-model.md `SteerQueueItem.id`／`project_id`／`message_id`／`text`／`created_at`／`status`／`bound_run_id`／`bound_turn_kind`）
- [x] T003 新增 `apps/web/src/lib/soft-steer.ts`：實作 `hasActiveCursorTurn`／`beginCursorTurn`／`endCursorTurn`／`enqueueSteer`／`discardSteerForRun`／`drainSteerQueue`（契約 contracts/soft-steer.md；欄位對齊 data-model.md `SteerQueueItem.status` enum `pending|draining|done|discarded`、`ActiveCursorTurn.kind`）
- [x] T004 [P] 單元測試：無 active turn 時 `hasActiveCursorTurn` false；begin／end 單飛（`tests/unit/soft-steer.test.ts`）
- [x] T005 [P] 單元測試：enqueue 寫 pending；discardSteerForRun 將 bound items → discarded（`tests/unit/soft-steer.test.ts`）

**Checkpoint**: soft-steer 模組可獨立測通

---

## Phase 3: User Story 1 - 建置進行中仍可說話並被接續 (P1) 🎯 MVP

**Goal**: implement 進行中跟進 → 200 steered；不中斷；回合結束 drain `--resume` 同一 `cursor_chat_id`

**Independent Test**: running 時 POST messages → steered；run 未 cancel；結束後有接續

### Tests

- [x] T006 [P] [US1] 單元：模擬 active implement turn 時 `postMessage`／enqueue 回 steered 且不抛 busy（`tests/unit/soft-steer.test.ts`）

### Implementation

- [x] T007 [US1] 包裝 `runProjectCursorAttempt`／`implementWithCursor`：進出呼叫 `beginCursorTurn`／`endCursorTurn`（`apps/web/src/lib/projects.ts`）
- [x] T008 [US1] 改 `postMessage`：有 active turn 時 insert user msg＋`enqueueSteer`，回 `{ steered: true, queued: true }`，**不** 409 busy（`apps/web/src/lib/projects.ts`；contracts/soft-steer.md）
- [x] T009 [US1] `endCursorTurn` 成功路徑呼叫 `drainSteerQueue`：合併 pending → resume 同一 `cursor_chat_id`，寫白話接續訊息（`apps/web/src/lib/soft-steer.ts` + `projects.ts`／`cursor-session.ts`）
- [x] T010 [US1] UI：`steered` 不 alert；composer 可於長任務再送（`apps/web/src/app/projects/[id]/page.tsx`）

**Checkpoint**: US1／SC-001／SC-002 可驗證

---

## Phase 4: User Story 2 - 對齊進行中連打不互搶 (P1)

**Goal**: clarify／clarify_followup 單飛；補充入隊而非並行第二 agent

**Independent Test**: 對齊 live 時連送兩則 → 皆入時間軸；無雙線完整對齊終態互覆蓋

### Implementation

- [x] T011 [US2] `runClarifyPass`／`runClarifyFollowUp` 包 `beginCursorTurn`／`endCursorTurn`；若已有 active turn，`postMessage` awaiting_confirm 分支改 enqueue 而非再 `void runClarifyFollowUp`（`apps/web/src/lib/projects.ts`）
- [x] T012 [US2] drain 在 `awaiting_confirm` 時以 clarify 跟進 prompt 接續（`apps/web/src/lib/soft-steer.ts`／`projects.ts`）

**Checkpoint**: SC-003 可驗證

---

## Phase 5: User Story 3 - 首則處理中可補話 (P2)

**Goal**: intent classify 進行中跟進入隊；結束後接續

**Independent Test**: 首則 classifying 中再送 → steered；首則結束後第二則被納入

### Implementation

- [x] T013 [US3] `runIntentClassify` 包 turn；active 時第二則走 enqueue（`apps/web/src/lib/projects.ts`）
- [x] T014 [US3] drain 在 draft／intent 後依既有意圖路徑或合併進下一回合（`apps/web/src/lib/soft-steer.ts`／`projects.ts`）

**Checkpoint**: US3 可驗證

---

## Phase 6: User Story 4 - 確認互斥與取消不受破壞 (P2)

**Goal**: confirm 仍 busy；cancel 作廢 bound queue

**Independent Test**: 雙重 confirm → 一 busy；cancel 後排隊不推進該建置

### Tests

- [x] T015 [P] [US4] 單元：discardSteerForRun 後 pending 不進 drain；confirm busy 語意回歸（`tests/unit/soft-steer.test.ts` 或既有 work-claim 測）

### Implementation

- [x] T016 [US4] `cancelRun`／revise supersede 呼叫 `discardSteerForRun`（`apps/web/src/lib/projects.ts`）
- [x] T017 [US4] 確認 `confirmRun`／messages 確認短語／claim 路徑**不**把第二次開工改成 enqueue（對齊 004；`apps/web/src/lib/projects.ts`）
- [x] T018 [US4] 核對 messages／confirm 路由仍 `assertOwnerWrite`（FR-011；`apps/web/src/app/api/projects/[id]/messages/route.ts`、`confirm/route.ts`）

**Checkpoint**: SC-004／SC-005

---

## Phase 7: Polish

- [x] T019 [P] 對照 `specs/005-soft-steer-chat/quickstart.md` 場景自檢並補缺測
- [x] T020 更新 `specs/001-atoms-demo-harness/contracts/cursor-runner.md` 一句：進行中跟進經 soft-steer drain resume（若契約需交叉引用）

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → US1 (MVP) → US2 → US3 → US4 → Polish
- US2／US3 依賴同一 turn／enqueue 基礎（Phase 2＋US1 的 postMessage 分支）
- US4 可與 US2／US3 部分並行，但 cancel 鉤子需在 drain 之後接上

## MVP

完成 Phase 1–3（T001–T010）即可演示建置中軟 Steer。

## Notes

- 實作時標記 tasks `[x]`
- 不放寬雙重 confirm；不硬中斷 agent process
