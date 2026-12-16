# Data Model: Soft Steer Chat

## Entities

### Project（既有，沿用）

| Field | Notes |
|-------|--------|
| id | 專案主鍵 |
| status | draft／awaiting_confirm／running／… — 主流程不變 |
| cursor_chat_id | 同一專案對話脈絡的 Cursor session id；drain 必須 `--resume` 此值（死 session 才 rotate） |
| idea / workspace_path / … | 不變 |

### ChatMessage（既有＋activity 擴充）

跟進訊息仍為 `role=user` 的普通訊息。建議 `activity_json`：

```json
{
  "type": "steer",
  "status": "queued" | "draining" | "applied" | "discarded",
  "reason": "mid_turn_followup" | "cancel_cleared" | "...",
  "bound_run_id": "<optional run id when enqueued during that run>"
}
```

白話 body 維持使用者原文；不得把佇列術語當主文案。

### ActiveCursorTurn（執行期＋可持久化快照）

表示「進行中助理回合」。

| Field | Type | Notes |
|-------|------|--------|
| project_id | string | |
| kind | enum | `intent` \| `clarify` \| `clarify_followup` \| `implement` \| `steer_drain` |
| run_id | string \| null | 有 run 時綁定 |
| started_at | string ISO | |
| message_id | string \| null | 觸發該回合的進度／使用者訊息（可選） |

In-process 必有登記（進出 `runProjectCursorAttempt`／階段入口）；可選寫入 store 以便觀測。同一 `project_id` **最多一個** active turn（單飛）。

### SteerQueueItem（新，持久化）

| Field | Type | Notes |
|-------|------|--------|
| id | string | 佇列項 id |
| project_id | string | |
| message_id | string | 對應 `chat_messages.id` |
| text | string | 送出時正文快照 |
| created_at | string ISO | 先進先出 |
| status | enum | `pending` \| `draining` \| `done` \| `discarded` |
| bound_run_id | string \| null | 入隊時的 run；cancel 該 run 時 discard |
| bound_turn_kind | string \| null | 入隊時的 turn kind |

儲存：`relay.json` 陣列 `steer_queue[]`（建議）或 workspace `.relay/steer-queue.json`；計劃以 **store 陣列** 為準，與專案同事務較易測。

## Relationships

```text
Project 1 ── * ChatMessage
Project 1 ── 0..1 ActiveCursorTurn（執行期）
Project 1 ── * SteerQueueItem (pending)
SteerQueueItem.message_id → ChatMessage
SteerQueueItem.bound_run_id → Run（可空）
Project.cursor_chat_id → Cursor session（專案外）
```

## State transitions

### SteerQueueItem

```text
(pending) --drain start--> (draining) --resume ok--> (done)
(pending) --cancel run / supersede--> (discarded)
(draining) --fail--> (pending|discarded) 依錯誤策略；預設可回 pending 一次
```

### ActiveCursorTurn

```text
(none) --start agent--> (active kind)
(active) --agent exit--> (none) then maybe start steer_drain if pending items
(active) --cancel--> (none); discard queue items bound to that run
```

### 與建置狀態機

- `project.status`／`run.status` 轉換**不**因 enqueue 改變。
- Drain 在 implement 成功後可觸發迭代式 resume；失敗／cancelled 不因 drain 標 ready。
- Confirm 開工仍只經 claim；與 queue 無關。

## Validation rules

- Enqueue 僅 owner 寫入路徑。
- Drain 前必須 `writeRelayAgentContext`，且使用當前 `cursor_chat_id`。
- 同一 project 不得並行兩個 Cursor turn（含 drain）。
- Discarded 項不得再自動 resume 被取消的 run。
