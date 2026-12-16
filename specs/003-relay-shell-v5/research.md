# Research: 003 Relay Shell v5

## 1. 入場閘門：預發憑證 vs 匿名 visitor

**Decision**: 以環境設定的預發憑證（邀請碼 **或** 帳號＋密碼）換取 HttpOnly **session cookie**；穩定 `userId` 作為專案 owner。匿名 `relay_vid` 不再作為進入主產品的方式。

**Rationale**: Spec Q5 要求對外以憑證入場、一組＝一使用者、登出回閘門。現有 visitor cookie 無法表達「帳密／邀請碼」語意。

**Alternatives considered**:
- 繼續只用 visitor cookie＋隱藏 URL：不符發布需求。
- 完整 OAuth／自助註冊：Spec 明確 Out of Scope。

## 2. 憑證存放與驗證

**Decision**: `RELAY_AUTH_USERS`（JSON 陣列）或同等 env：每筆含 `id`、可選 `username`/`passwordHash` 或 `inviteCode`（invite 可比對明文／雜湊）。登入成功後 session 含 `userId`（＝憑證 `id`），密碼不回傳前端。

**Rationale**: Demo 規模小；部署時注入即可；雜湊密碼優於明文（即便 Demo 也建議 hash）。

**Alternatives considered**:
- SQLite users 表：過度；本輪不需要自助管理 UI。
- 單一共用密碼：違反「一組＝一使用者」隔離。

## 3. 與既有 `owner_visitor_id` 對齊

**Decision**: Session `userId` 寫入／比對既有 `owner_visitor_id` 欄位（語意升級為 owner user id，欄位名可暫不 migration 以降低風險）。Login 成功後專案列表依該 id 過濾。**當 `RELAY_AUTH_USERS` 已設定（入場模式開啟）時，關閉「無 owner → legacy 開放」旁路**；舊資料需遷移 owner 或僅限本機未設憑證時相容。

**Rationale**: 最少改動 `assertProjectAccess`；同時滿足 FR-000 未授權不可讀專案。

**Alternatives considered**:
- 新欄位 `owner_user_id`＋雙讀：較清晰但遷移成本高。
- 登入時把 visitor cookie 設成 userId：混淆兩種語意，登出難清理。
- 保留 legacy 旁路於正式發布：違反入場隔離，否決。

## 4. Share 只讀例外

**Decision**: 保留既有 share token 只讀存取；**列表／建立／寫入**需 session。Quickstart 與 UI 註明：分享連結可不登入預覽，但無法進 Home 側欄。

**Rationale**: Spec FR-017／US0-6 允許文件化例外，避免削弱 001 分享能力。

## 5. 殼層資訊架構

**Decision**:
- `/login` 入場
- `/` Home（AppShell＋composer）
- `/projects` 全部專案次要總覽
- `/projects/[id]` 工作區（AppShell 預設 collapsed）
- New project → `router.push('/')`＋focus composer（不 POST 空專案）

**Rationale**: 對齊澄清 Q1/Q2 與 Prototype。

## 6. 偏好與主題

**Decision**: `localStorage` 鍵（如 `relay.shell.prefs`、`relay.split.chatWidth`、`relay.shell.panels`、`relay.shell.collapse`）；Appearance 以 `document.documentElement`／`body` class `theme-dark`＋`prefers-color-scheme` 處理 System。

**Rationale**: Q3 僅本機；Q4 完整三主題。

## 7. Prototype 不回歸策略

**Decision**: 工作區頁以「抽殼層、保核心」重構：既有 MessageBubble／SSE／intent／files／preview／assets 邏輯保留在 `projects/[id]/page.tsx` 或拆出 hooks，外層只包 AppShell。驗收對照 spec 附錄 16 項。

**Rationale**: 使用者明確要求 Prototype 示意≠可漏實作。

## 8. 行業對齊（摘要）

**Decision**: Rail＋hover 名稱；工作區預設收合；Home＝composer＋建議；設定用 sheet 非重路由。

**Rationale**: ChatGPT／Cursor 殼層慣例與 003 研究筆記一致。
