# Contract: Soft Steer（對話跟進）

## `POST /api/projects/:id/messages`

既有欄位：`text`／`body`、可選 idempotency。

### 當專案有 ActiveCursorTurn

| | |
|--|--|
| HTTP | **200** |
| 行為 | 寫入 user `ChatMessage`；建立／追加 `SteerQueueItem`（pending）；**不** abort 當前 turn；**不**並行再開 clarify／intent／implement |
| Body（示意） | `{ "messageId": "...", "steered": true, "queued": true }` |
| 禁止 | `409` + `code: "busy"` 用於此類**對話跟進** |

### 當無 ActiveCursorTurn（idle）

維持既有意圖／對齊／確認路徑與回應形狀（可含 `classifying`／`awaitingConfirm`／`confirmed` 等）。

### 確認開工類（非本契約放寬）

`POST .../confirm`、訊息路徑中的「確認開始建置」短語、以及進行中再次 confirm／resume／retry：

| | |
|--|--|
| 忙碌 | 仍 **409** `{ "error": { "code": "busy", "message": "..." } }` |
| 行為 | **不**因軟 Steer 改為排隊第二次開工（對齊 004） |

## 內部：Turn lifecycle

### `beginCursorTurn(projectId, kind, …)`

- 若已有 active turn → 呼叫端應改走 enqueue，不得再 spawn。
- 登記 active；然後才 `runProjectCursorAttempt`。

### `endCursorTurn(projectId, …)`

1. 清除 active。
2. 若存在 pending `SteerQueueItem` 且專案未因 cancel 作廢該批：
   - 標記 draining；
   - `writeRelayAgentContext`；
   - `beginCursorTurn(..., kind=steer_drain)`；
   - `--resume` 同一 `cursor_chat_id`，prompt 合併所有 pending 正文；
   - 成功後 items → done；更新對應 message activity；
   - 時間軸可插一則白話 mike／system「已依你的補充繼續」（非技術佇列詞）。
3. Cancel 路徑：bound 到該 run 的 pending → discarded；不進 drain。

## Runner

沿用既有：

```bash
agent -p --force --trust --resume "$CHAT_ID" --output-format stream-json "$STEER_PROMPT"
```

Session 死亡 → 既有 rotate＋bootstrap（讀 `.relay/chat-history.md`）。

## SSE／UI

- 跟進入時間軸後既有 SSE／reload 可見即可。
- 前端：`steered === true` → 清空 composer、**不** alert；可選短提示「將在目前步驟後接續」。
- Composer 不因長任務全程 disable（僅短 HTTP in-flight 可 debounce）。

## 權限

`assertOwnerWrite`；只讀 share → 既有 403／拒絕寫入。

HTTP 檔案 API（`listFiles`／`readFileSafe`／訪客 `writeFileSafe`）MUST 拒絕 `.relay/**`（403 `forbidden`），避免 session id／絕對路徑外洩。

## 限制與冪等

| 規則 | 值 |
|------|-----|
| 單則訊息上限 | 4000 字（超長 → 400 `validation_error`） |
| Pending 佇列上限 | 8 則（滿 → 400 `validation_error`） |
| Idempotency | `Idempotency-Key`／`idempotencyKey` 於 steer enqueue 去重，回傳既有 `messageId`＋`replay: true` |

入隊成功時時間軸可插白話提示「已收下，將在目前步驟後接續。」
