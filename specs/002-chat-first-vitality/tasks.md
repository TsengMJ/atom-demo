# Tasks: Relay 002 — 對話優先空白態、構想意圖與 Higgsfield 活力

**Input**: Design documents from `/specs/002-chat-first-vitality/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: 含意圖分類單元測試（對齊 SC-002 腳本化案例）；其餘以 quickstart 手動／半自動驗收為主。

**Organization**: 依 user story 分階段，可獨立驗收。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可平行（不同檔、無未完成依賴）
- **[Story]**: US1–US7 對應 spec 故事

---

## Phase 1: Setup

**Purpose**: 分支與文件錨點，不改行為

- [x] T001 確認工作於 `002-chat-first-vitality` 相關變更，並在 `README.md` 增加「002 迭代」指向 `specs/002-chat-first-vitality/quickstart.md` 的連結段落
- [x] T002 [P] 新增 `apps/web/src/lib/starters.ts`：匯出 4 則 StarterPrompt（`id`/`label`/`fullText`/`sortOrder`，對齊 data-model.md `StarterPrompt.*`）
- [x] T003 [P] 新增空態插畫目錄 `apps/web/public/empty/`（至少 1 張中央 hero、1 張面板空狀態用 SVG／PNG，灰階低對比）

---

## Phase 2: Foundational

**Purpose**: 阻擋所有故事的共享能力（意圖模組骨架、設定、訊息入口鉤子）

**⚠️ CRITICAL**: 完成本階段後才能開 US 實作合併

- [x] T004 在 `packages/harness/src/intent.ts` 實作 `classifyIdeaIntent` 與型別，對齊 `contracts/intent.md` 與 data-model.md `IdeaIntent.result`（`non_idea`｜`ambiguous`｜`idea`）
- [x] T005 [P] 從 `packages/harness/src/index.ts` 匯出 intent API
- [x] T006 擴充 `apps/web/src/lib/config.ts`：`assetProvider`（預設敘事 `higgsfield`）、`assetPipelineReady`／讀取就緒檔或 env；弱化「HF＝已配置」宣告（對齊 data-model.md `AssetPipelineReadiness.*`）
- [x] T007 重構 `apps/web/src/lib/projects.ts` 的 `postMessage`／構想寫入路徑：先落 user 訊息，再呼叫意圖；**移除**「無 idea 則首則必為構想」分支（為 US2 鋪路，可先 stub `idea` 路徑仍走舊拆解）
- [x] T008 [P] 擴充 Asset 來源型別／寫入：允許 `source=higgsfield` 與可選 `mock`（data-model.md `Asset.source`、`Asset.mock`）於 `apps/web/src/lib/store.ts`／相關型別

**Checkpoint**: 意圖函式可單測；訊息入口不再位置綁死構想

---

## Phase 3: User Story 1 — ChatGPT 式空白態與建議 (P1) 🎯 MVP UI

**Goal**: 空專案整頁置中 composer＋建議填入不送出；有訊息後回雙欄

**Independent Test**: 新建專案見中央輸入與 ≥3 建議；點建議只填入；送出後可回雙欄

- [x] T009 [US1] 在 `apps/web/src/app/projects/[id]/page.tsx` 依「無 user 訊息」切換 `emptyChat` 整頁置中布局；隱藏／弱化 Preview 首屏（對齊 FR-006）
- [x] T010 [P] [US1] 新增 `apps/web/src/components/StarterChips.tsx`：渲染 `starters.ts`；onSelect 只填 composer
- [x] T011 [US1] 接上 composer 受控／預填邏輯於 `page.tsx`（點建議 MUST NOT 呼叫 send）
- [x] T012 [US1] 有 user 訊息或 status∈{awaiting_confirm,running,ready,failed} 時隱藏 starters 並恢復雙欄（FR-009）
- [x] T013 [P] [US1] 更新／移除首屏「Preview empty」為主訊息的體驗（`apps/web/src/app/api/projects/[id]/preview-html/route.ts` 或前端不掛載 iframe 於 emptyChat）

**Checkpoint**: US1 可獨立走查 SC-001（輸入處＋建議可見）

---

## Phase 4: User Story 2 — 意圖判定取代首則＝idea (P1)

**Goal**: 非構想角色引導；構想才更新 idea 並拆解；模糊需確認

**Independent Test**: 「你好你可以做什麼」不開 confirm／Run；其後明確構想才進拆解

- [x] T014 [P] [US2] 完善 `packages/harness/src/intent.ts` 規則：問候／能力詢問→`non_idea`；建置句→`idea`；其餘信心不足→`ambiguous`；填 `reason`／`replyPersona`／`replyBody`（data-model.md `IdeaIntent.*`）
- [x] T015 [P] [US2] 新增 `tests/unit/intent.test.ts`：覆蓋問候、starter 全文、過短、明確「做一個電商頁」
- [x] T016 [US2] 完成 `apps/web/src/lib/projects.ts`：`non_idea`／`ambiguous` 寫入角色訊息＋`ChatMessage.activityJson` intent 卡（data-model.md `ChatMessage.activityJson`、`IdeaIntent.messageId`／`projectId`／`result`／`reason`／`adoptedIdea`／`createdAt`），**不**更新 `Project.idea`、**不** enqueue decompose；`idea` 才更新 `Project.idea` 並走拆解
- [x] T017 [US2] 實作模糊確認路徑：`POST .../intent/confirm` 於 `apps/web/src/app/api/projects/[id]/intent/confirm/route.ts` **或**等價「再送確認句」並在程式註解／quickstart 對齊 `contracts/http-api.md`
- [x] T018 [US2] 前端顯示引導訊息與（若有）確認 CTA 於 `page.tsx`／時間軸元件
- [x] T019 [US2] 迭代訊息：已有 idea 時依意圖走 iterate vs 純問答，避免誤當「新的第一構想」

**Checkpoint**: SC-002 腳本案例通過

---

## Phase 5: User Story 3 — Cursor × Higgsfield 配置與驗證 (P1)

**Goal**: 正式產圖主路徑 Higgsfield；就緒自檢；未就緒不可冒充成功

**Independent Test**: quickstart §4 自檢；未配置時 ready=false／失敗可見

- [x] T020 [US3] 更新 implement prompt 組裝（`apps/web/src/lib/projects.ts` 或 harness）：要求 Cursor 用 Higgsfield 產圖並寫入 `assets/`（`contracts/higgsfield-cursor.md`）
- [x] T021 [P] [US3] 新增 `scripts/higgsfield-smoke.sh`（或 `packages/cursor-runner` 輔助）：在與 `agent -p` 相同環境探測／產一張測試圖；寫入 `data/asset-pipeline-readiness.json`（data-model.md `AssetPipelineReadiness.ready`／`path`／`detail`；`ide_mcp_only` 不得單獨 ready=true）
- [x] T022 [US3] `GET /api/ops/asset-pipeline` 於 `apps/web/src/app/api/ops/asset-pipeline/route.ts` 回傳就緒摘要（無秘密）
- [x] T023 [US3] 產圖嘗試寫入／對齊 data-model.md `AssetGenerationRequest.id`／`projectId`／`runId`／`provider`／`status`／`errorSummary`／`assetId`；失敗／未就緒時時間軸摘要＋禁止未標示 mock 當成功（HF 後備標示 `Asset.mock`）
- [x] T024 [P] [US3] README／`specs/002-chat-first-vitality/quickstart.md` 補齊 Marketplace＋CLI 登入與 Relay 路徑自檢步驟（FR-018）

**Checkpoint**: SC-005 文件步驟可執行；未就緒行為符合 SC-006

---

## Phase 6: User Story 4 — Preview／Assets／殼層圖片活力 (P1)

**Goal**: 含圖示範 Preview＋Assets；空態殼層插畫

**Independent Test**: 電商／Landing 完成後 Preview 有圖、Assets 有項；空態有插畫

- [x] T025 [US4] 確保建置產物／mockImplement 路徑能引用 `assets/` 圖片於 Preview HTML／前端（`packages/harness` 與 workspace 模板）；純文字／無視覺需求構想不強制堆砌無關圖（spec US4-5）
- [x] T026 [US4] Higgsfield（或標示後備）成功圖登錄 Assets 且 Preview 可見（延續 T020／T008）
- [x] T027 [P] [US4] 中央空白態套用 `public/empty/` hero 於 `page.tsx`／`EmptyHeroArt` 元件（SC-008）
- [x] T028 [P] [US4] Preview／Assets 空狀態克制插畫（主面板 empty UI）
- [x] T029 [US4] 產圖部分失敗時保留可互動預覽＋時間軸失敗紀錄（對齊 US6 重疊部分）

**Checkpoint**: SC-004／SC-008 可走查

---

## Phase 7: User Story 5 — 四類常用 starter 內容 (P2)

**Goal**: 四則建議類型正確且可跑出互動預覽

**Independent Test**: 四類文案可見；任一跑通核心互動

- [x] T030 [US5] 審核並定稿 `apps/web/src/lib/starters.ts` 四類全文（電商／Landing／作品集／預約表單），與能力相符
- [x] T031 [US5] 必要時微調 harness `buildScopeFromIdea`／模板，使四類構想能拆出合理 scope（`packages/harness/src/index.ts`）
- [x] T032 [US5] 用一則 starter 跑通 quickstart §3 並記錄於交付說明

**Checkpoint**: SC-003

---

## Phase 8: User Story 6 — 誤判／失敗可恢復 (P2)

**Goal**: 取消確認、重試、不摧毀成功預覽

**Independent Test**: 誤判可取消；產圖失敗可重試；舊預覽仍在

- [x] T033 [US6] 確認／取消拆解與 ambiguous 取消路徑不強制 implement（`projects.ts`＋confirm UI）
- [x] T034 [US6] 產圖／建置重試入口與冪等鍵不互相踩踏（沿用 Run.idempotencyKey 行為並覆蓋新 intent 觸發）
- [x] T035 [US6] 回歸：失敗後 `ready` 預覽仍可載入

**Checkpoint**: SC-006

---

## Phase 9: User Story 7 — 001 主路徑相容 (P2)

**Goal**: 拆解確認、持久化、多專案空白態隔離仍成立

**Independent Test**: 明確構想→confirm→互動；第二空專案同樣空白態

- [x] T036 [US7] 回歸拆解 confirm modal 與 Save→Preview 刷新未被 002 破壞
- [x] T037 [US7] 儀表板新建第二專案驗證 emptyChat 與資料隔離（`apps/web/src/app/page.tsx` 文案去掉「first message = idea」）
- [x] T038 [US7] 跑 quickstart §7 checklist 並修正回歸缺陷

**Checkpoint**: SC-007

---

## Phase 10: Polish

- [x] T039 [P] 全域文案：將訪客可見「Hugging Face 產 icon」改為 Higgsfield／條件化（`projects.ts` 訊息模板等）
- [x] T040 [P] `.env.example` 註明 `RELAY_ASSET_PROVIDER`、就緒檔、HF 僅後備
- [x] T041 執行 `specs/002-chat-first-vitality/quickstart.md` 全節驗證並把缺口補任務或修 bug
- [x] T042 [P] 更新 `specs/002-chat-first-vitality/checklists/requirements.md` Notes：計劃／任務已對齊澄清後 spec

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 → Phase 2 → US 階段
- **MVP 建議順序**: Phase1–2 → US1 → US2 → US3 → US4 → US5 → US6 → US7 → Polish
- US1 與 US2 在 T007 完成後可部分平行（UI vs 意圖規則），但合併 messages 行為需 US2 完成才算產品正確
- US3 與 US4 緊耦合（產圖→Preview）；US4 殼層插畫可與 US3 平行（T027／T028）
- US5 依賴 US1 starters＋US2 構想路徑
- US6／US7 依賴主路徑穩定

### Parallel Opportunities

```text
T002 ∥ T003
T005 ∥ T006 ∥ T008
T010 ∥ T013
T014 ∥ T015
T021 ∥ T024
T027 ∥ T028
T039 ∥ T040 ∥ T042
```

### MVP scope

- **最小可演示**: T001–T013＋T014–T019（空白態＋意圖）即可展示 002 核心體驗
- **評審完整**: 加上 US3–US4（Higgsfield＋圖）與 US7 回歸

---

## Independent Test Criteria（摘要）

| Story | Test |
|-------|------|
| US1 | 空專案中央輸入＋建議填入不送出 |
| US2 | 問候不 Run；構想才拆解 |
| US3 | headless／runner 等價自檢真實產圖 |
| US4 | Preview／Assets 有圖；空態有插畫 |
| US5 | 四類 starter 文案與一則跑通 |
| US6 | 失敗／取消可恢復 |
| US7 | 001 主路徑＋多專案 |

---

## Notes

- data-model 約束以 `data-model.md` 為準；任務中的 `Entity.field` 引用即實作依據。
- 不在本任務清單自動執行 `/speckit-implement`。
