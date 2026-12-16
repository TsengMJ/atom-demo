# Contract: HTTP / SSE API（Relay）

Base: `/api`（同源）。錯誤體：`{ "error": { "code": string, "message": string } }`。

## Projects

### `GET /api/projects`
→ `{ "projects": ProjectSummary[] }`

### `POST /api/projects`
Body: `{ "title"?: string }`（可空）  
→ `{ "project": Project }`（`status=draft`，**不**立即 enqueue Run）  
首輪生成：進入工作區後，**首則** `POST /api/projects/:id/messages` 帶構想文字才建立／觸發 Run。

### `GET /api/projects/:id`
→ 專案詳情 + 最新 Run 摘要

### `POST /api/projects/:id/messages`
Body: `{ "text": string }`  
→ `{ "message": ChatMessage, "runId"?: string }`  
空／過短 → `400 validation_error`

### `POST /api/projects/:id/confirm`
確認拆解門檻 → 繼續 implement  
→ `{ "run": Run }`

### `POST /api/projects/:id/runs/:runId/retry`
手動重試失敗 Run  
→ `{ "run": Run }`

### `POST /api/projects/:id/cancel`
取消進行中 Run  
→ `{ "run": Run }`

### `GET /api/projects/:id/files`
→ 檔案樹

### `GET /api/projects/:id/files/*`
→ 檔案內容

### `PUT /api/projects/:id/files/*`
Body: `{ "content": string }`  
→ 保存後觸發 Preview 刷新訊號 `{ "ok": true, "previewRev": number }`

### `GET /api/projects/:id/assets`
Query: `type=image|video|audio|all`  
→ `{ "assets": Asset[] }`

### `POST /api/projects/:id/assets/generate`（內部／工具）
Body: `{ "prompt": string, "filename"?: string }`  
→ `{ "asset": Asset }`  
HF 失敗 → `502 asset_generation_failed`（可重試）

### `GET /api/share/:token`
以 Share 連結開啟專案（唯讀或可寫：本輪可寫以便評測）

## Events

### `GET /api/projects/:id/events`（SSE）
Event types:
- `stage` — 階段變更
- `activity` — 動作卡／步驟
- `attempt` — Cursor attempt 開始／心跳／重試／結束
- `message` — 新聊天訊息
- `preview` — 預覽可刷新
- `run_status` — Run 狀態
- `error` — 可讀錯誤

## Preview

### `GET /preview/:projectId/*`
託管生成應用靜態／SSR 入口；與 Relay UI 分離路徑。
