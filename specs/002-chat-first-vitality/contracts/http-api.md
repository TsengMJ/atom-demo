# Contract: HTTP API（002 增量）

基線見 `specs/001-atoms-demo-harness/contracts/http-api.md`。下列為行為變更與新端點。

## `POST /api/projects/:id/messages`

### Request

```json
{ "body": "string" }
```

### Behavior changes（相對 001）

1. 永遠先持久化 `role=user` 訊息（通過空／過短校驗後）。
2. 呼叫意圖判定：
   - **`non_idea`**: 回寫 Mike／Alex 引導訊息；**不**更新 `idea`；**不**建立 decompose Run。Response 含 `intent: "non_idea"`。
   - **`ambiguous`**: 回寫澄清訊息（可含確認 CTA）；**不** Run。Response 含 `intent: "ambiguous"`。
   - **`idea`**: 更新 `idea`；建立／繼續既有拆解流程（含 confirm gate）。Response 含 `intent: "idea", runId?`。
3. **禁止**僅因「專案尚無 idea」就把任意首則當構想。

### Response（示意）

```json
{
  "messageId": "...",
  "intent": "non_idea | ambiguous | idea",
  "runId": null,
  "awaitingConfirm": false
}
```

## `POST /api/projects/:id/intent/confirm`（新，可選但建議）

當上一則為 `ambiguous`，使用者確認「以此為構想」：

```json
{ "messageId": "...", "confirm": true }
```

- `confirm: true` → 視同 `idea`，更新 idea 並啟動拆解。
- `confirm: false` → 僅對話，不 Run。

若實作選擇「使用者直接再送一則明確構想」而不做獨立端點，MUST 在 quickstart 說明等價路徑，且 tasks 需覆蓋測試。

## `GET /api/projects/:id`

### Response 增量欄位（可選）

```json
{
  "project": { "...": "..." },
  "ui": {
    "emptyChat": true,
    "starters": [
      { "id": "ecommerce", "label": "...", "fullText": "..." }
    ]
  },
  "assetPipeline": {
    "provider": "higgsfield",
    "ready": false,
    "detail": "not verified on headless path"
  }
}
```

- `emptyChat: true` 當無 user 訊息；前端據此渲染整頁空白態。
- `starters` 亦可純前端靜態；若靜態，合約可不回傳，但文案 MUST 與 `lib/starters.ts` 一致。

## `GET /api/ops/asset-pipeline`（營運／本機，建議）

回傳 `AssetPipelineReadiness`。**MUST NOT** 含 token。訪客可 404 或僅限本機；至少 README 自檢指令等價。

## Errors

| Code | When |
|------|------|
| `validation_error` | 空／過短 body |
| `conflict` | 進行中 Run 且策略為拒絕新 idea 觸發 |
| `not_ready` | （若有強制）產圖必備但 pipeline 未就緒 — 預設不阻塞純對話／非圖建置 |
