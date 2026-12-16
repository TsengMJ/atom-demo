# Tasks: Relay 003 — ChatGPT 式殼層 v5＋入場閘門

**Input**: Design documents from `/specs/003-relay-shell-v5/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: 以 quickstart 手動驗收為主；可選 Vitest 覆蓋 auth 驗證與 status-copy（未強制 TDD）。

**Organization**: 依 user story（US0–US7）分階段；Prototype 不回歸清單落在 US3。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可平行（不同檔）
- **[Story]**: US0＝入場；US1＝Home；US2＝側欄 rail；US3＝工作區不回歸；US4＝白話狀態／chips；US5＝設定 sheet；US6＝清場／panel 記憶；US7＝載入／競態

---

## Phase 1: Setup

**Purpose**: 文件錨點與目錄骨架

- [x] T001 在 `README.md` 增加「003 殼層」段落，連結 `specs/003-relay-shell-v5/quickstart.md` 與憑證環境變數說明
- [x] T002 [P] 新增空元件／模組檔案骨架：`apps/web/src/lib/auth.ts`、`apps/web/src/lib/shell-prefs.ts`、`apps/web/src/lib/status-copy.ts`、`apps/web/src/components/AppShell.tsx`（可先 export stub）
- [x] T003 [P] 新增 `apps/web/src/app/login/page.tsx` 佔位（未接 API 前顯示入場表單 UI）

---

## Phase 2: Foundational — Auth 與閘門

**Purpose**: 所有已登入故事的前置；對齊 `contracts/http-auth.md` 與 data-model

**⚠️ CRITICAL**: 完成本階段後才能合併需登入的 UI 故事

- [x] T004 在 `apps/web/src/lib/auth.ts` 實作憑證載入與驗證：對齊 data-model.md `AccessCredential.id`／`username`／`passwordHash`／`inviteCode`／`displayName`；支援邀請碼或帳密（env `RELAY_AUTH_USERS`）
- [x] T005 在 `apps/web/src/lib/auth.ts` 實作 session 簽發／讀取／清除：對齊 data-model.md `Session.userId`／`issuedAt`／`expiresAt` 與 HttpOnly cookie
- [x] T006 [P] 新增 `apps/web/src/app/api/auth/login/route.ts`：POST 對齊 `contracts/http-auth.md`
- [x] T007 [P] 新增 `apps/web/src/app/api/auth/logout/route.ts` 與 `apps/web/src/app/api/auth/me/route.ts`
- [x] T008 更新 `apps/web/src/lib/access.ts`／`apps/web/src/lib/projects.ts`：新建與列表以 `session.userId` 寫入／過濾 `Project.owner_visitor_id`（語意＝owner user id，data-model.md `Project.owner_visitor_id`）；**當 `RELAY_AUTH_USERS` 已設定時關閉「無 owner 的 legacy 開放存取」旁路**，避免未登入／他者讀到舊資料（對齊 FR-000／FR-000a）
- [x] T009 新增閘門：未登入造訪 `/`、`/projects`、`/projects/[id]` 導向 `/login`（`apps/web/src/middleware.ts` 或 layout 守衛）；API 列表／寫入回 401；**排除**既有 share 只讀路徑（對齊 `contracts/http-auth.md`）
- [x] T010 完成 `apps/web/src/app/login/page.tsx`：邀請碼與／或帳密表單、錯誤態、成功進 `/`

**Checkpoint**: quickstart 場景 A 步驟 1–2、6 可跑（單使用者入場）

---

## Phase 3: User Story 0 — 登出回閘門與隔離 (P1)

**Goal**: Sign out 回 `/login`；帳號 A／B 專案隔離

**Independent Test**: 登出後受保護頁不可進；bob 看不見 alice 專案

- [x] T011 [US0] User 選單 Sign out 呼叫 logout 並 `router` 至 `/login`（`AppShell`／側欄 user menu）
- [x] T012 [US0] 驗證 `GET /api/projects` 僅回當前 `Session.userId` 的專案；跨使用者專案 API 403（沿用 `assertProjectAccess`）
- [x] T013 [P] [US0] 文件化 share 只讀例外：未登入分享連結行為寫入 `README.md` 或 quickstart（對齊 FR-017）

**Checkpoint**: SC-001a、SC-008

---

## Phase 4: User Story 1 — Home 對話入口 (P1) 🎯 MVP 殼層入口

**Goal**: `/`＝Home；送出建專案＋過渡；「全部專案」次要頁

**Independent Test**: 登入後 Home 見建議；送出有過渡並進工作區

- [x] T014 [US1] 重寫 `apps/web/src/app/page.tsx` 為 Home：中央品牌／說明／StarterChips／composer（重用 `StarterChips`、`STARTERS`）；**不得**再以卡片牆為唯一首屏
- [x] T015 [US1] 實作送出流程：顯示建立過渡（skeleton）→ `POST /api/projects` → 導向 `/projects/:id` 並送出首則訊息（或建立時帶入）
- [x] T016 [P] [US1] 新增 `apps/web/src/app/projects/page.tsx`「全部專案」次要總覽（卡片／列表，點進工作區）
- [x] T017 [US1] Home／總覽包上 `AppShell`（側欄可先簡版列表）
- [x] T018 [US1] 建立失敗時結束過渡、保留 composer、顯示錯誤

**Checkpoint**: SC-001（入場後）

---

## Phase 5: User Story 2 — 側欄／rail／hover (P1)

**Goal**: 展開列表、收合 rail、tip＝專案名、New→Home、本機記住收合

**Independent Test**: 工作區 rail hover 可見名稱；New project 回 Home 聚焦

- [x] T019 [US2] 實作 `apps/web/src/components/ProjectRail.tsx`：展開項（標題、狀態點、meta、active）；收合僅點；對齊 data-model.md `ShellPreferences.collapse.*`／`railDefault`
- [x] T020 [US2] 實作浮動 tip（固定定位，防 overflow 裁切）：主文專案名稱＋狀態白話
- [x] T021 [US2] New project 按鈕：`router.push('/')` 並 focus Home composer（**不**立刻 POST 空專案）
- [x] T022 [US2] `apps/web/src/lib/shell-prefs.ts` 讀寫 collapse／railDefault（data-model.md `ShellPreferences.railDefault`／`collapse.home`／`collapse.ws`）；工作區預設收合
- [x] T023 [US2] 將 ProjectRail 接入 `AppShell` 並在 Home／工作區／全部專案共用

**Checkpoint**: SC-002

---

## Phase 6: User Story 3 — 工作區殼層不回歸 (P1)

**Goal**: `projects/[id]` 外層 AppShell；既有雙欄與 API 行為不降級

**Independent Test**: spec 附錄不回歸清單逐項手動過

- [x] T024 [US3] 重構 `apps/web/src/app/projects/[id]/page.tsx`：外層包 `AppShell`；內層保留 emptyChat／雙欄、SSE、MessageBubble、intent CTA、clarify、Cancel／Retry、Share、Delete、Rename
- [x] T025 [US3] Share 改為真實 share URL＋成功 toast（含連結預覽字串）；禁止 Prototype 假網域
- [x] T026 [P] [US3] 確認 Preview Web/Mobile/Reload、Code FileTree+Save、Assets 篩選仍可用（回歸修復若重構破壞）
- [x] T027 [P] [US3] 確認分割線寬度記憶（`relay.split.chatWidth`）與 IME／busy 送出行為仍正確
- [x] T028 [US3] 對照 spec 附錄 1–15 寫入 `specs/003-relay-shell-v5/quickstart.md` 勾選表或 README 回歸清單

**Checkpoint**: SC-003、SC-005

---

## Phase 7: User Story 4 — 白話狀態與情境 chips (P1)

**Goal**: 頂欄白話＋下一步；chips 依狀態

**Independent Test**: awaiting_confirm／ready／failed 文案與 chips 可區分

- [x] T029 [P] [US4] 實作 `apps/web/src/lib/status-copy.ts`：機器狀態→白話 label／next（含 verifying→建置中）
- [x] T030 [US4] 新增 `StatusPlain` 並接入工作區頂欄（取代／補強 raw status pill）
- [x] T031 [US4] 新增／擴充 `SuggestChips`：awaiting_confirm／ready／failed 集合；點擊填入或觸發確認／Retry；尊重 `ShellPreferences.showChips`

**Checkpoint**: SC-004

---

## Phase 8: User Story 5 — Settings／Preferences／Appearance (P2)

**Goal**: sheet 三頁；本機偏好；完整主題；Sign out 已在 US0

**Independent Test**: 改主題與 rail 預設後重新整理仍在

- [x] T032 [US5] 實作 `apps/web/src/components/SettingsSheet.tsx`：Settings／Preferences／Appearance tabs
- [x] T033 [US5] Preferences 綁定 data-model.md `ShellPreferences.enterToSend`／`showChips`／`autoPreview`／`railDefault` 並即時生效
- [x] T034 [US5] Appearance：Light／Dark／System（data-model.md `ShellPreferences.theme`／`density`／`chatWidth`）；System 跟 `prefers-color-scheme`
- [x] T035 [US5] Settings：顯示名稱與語言（data-model.md `UserProfile.displayName`／`accountLabel`、`ShellPreferences.lang`）；危險清空需二次確認（FR-020）
- [x] T036 [US5] 側欄 user menu 開啟 sheet；Save 寫 `shell-prefs.ts`

**Checkpoint**: SC-006（偏好部分）

---

## Phase 9: User Story 6 — 清場快捷與 panel 記憶 (P2)

**Goal**: 側欄 Retry／Delete；每專案記住主面板；autoPreview

- [x] T037 [US6] ProjectRail 展開態：failed／cancelled／draft 快捷 Retry／Delete（刪除確認）
- [x] T038 [US6] 持久化 `ShellPreferences.panels`（data-model.md `ShellPreferences.panels`）；進入專案還原 preview｜code｜assets
- [x] T039 [US6] 建置變 ready 且 `autoPreview` 時若在 code／assets 則切 preview

**Checkpoint**: SC-006（panel）

---

## Phase 10: User Story 7 — 載入／競態／錯誤 (P2)

**Goal**: skeleton、過期回應不覆寫、404／403 回 Home

- [x] T040 [US7] 專案列表／工作區載入 skeleton，避免空閃爍
- [x] T041 [US7] 快速切專案：請求序號或 abort，禁止過期 payload 覆寫 UI（SC-007）
- [x] T042 [US7] 專案不存在／無權限：可理解錯誤並導回 Home 或全部專案

---

## Phase 11: Polish

- [x] T043 [P] 對照 `prototypes/relay-ux-v5.html` 做視覺走查（rail tip、sheet、Home 過渡）並修明顯落差
- [x] T044 [P] 跑完整 `specs/003-relay-shell-v5/quickstart.md` 場景 A–D 並記錄結果於 PR 描述
- [x] T045 確認 Dark 主題主要文字／邊框對比可讀（SC／FR-019）

---

## Dependencies

```text
Phase1 Setup
  → Phase2 Auth 基礎
    → US0 登出／隔離
    → US1 Home（可與 US2 平行於 Auth 完成後）
    → US2 Rail
      → US3 工作區搬殼（依賴 AppShell／Rail）
        → US4 狀態／chips
        → US5 Settings
        → US6 清場／panels
        → US7 競態
          → Polish
```

## Parallel opportunities

- T002／T003；T006／T007；T016；T029；T043／T044
- Auth 完成後 US1 與 US2 可分人平行，再匯合 US3

## MVP 建議

1. Phase2＋US0＋US1＋US2＋US3（可評審：入場、Home 開專案、rail、主路徑不回歸）
2. 再補 US4–US6 與主題
3. US7／Polish 收尾

## Independent test criteria（摘要）

| Story | 獨立驗收 |
|-------|----------|
| US0 | 登出回 login；跨帳隔離 |
| US1 | Home 開專案＋全部專案入口 |
| US2 | rail tip 名稱；New→Home |
| US3 | 附錄不回歸清單 |
| US4 | 白話狀態＋情境 chips |
| US5 | 本機偏好＋三主題 |
| US6 | 快捷清場＋panel 記憶 |
| US7 | 無錯位覆寫 |
