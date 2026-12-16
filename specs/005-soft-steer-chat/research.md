# Research: 進行中軟轉向（Soft Steer Chat）

## 1. Soft Steer vs Cursor IDE Steer

**Decision**: 以「當前 Cursor CLI 回合結束後，同一 `cursor_chat_id` `--resume` 接續」實作軟 Steer；不嘗試中途注入正在跑的 `agent` process。

**Rationale**: `agent -p --force --trust --resume <chatId> <prompt>` 為一次 spawn 一輪；stdin 為 ignore；CLI 無 IDE「New Messages → Steer」中途注入。`agent persist` 僅斷線續跑，仍非中途塞訊息。規格已接受此近似。

**Alternatives considered**:
- 硬 Steer（abort + 立刻 resume）— 使用者明確選軟 Steer（1A），且易丟半成品。
- 檔案輪詢讓 agent 自己讀跟進 — 不可靠、延遲不定、難測。
- 等待官方 mid-run API — 目前無，阻塞交付。

## 2. 進行中判定範圍

**Decision**: 「進行中助理回合」= 該專案有登記中的 Cursor CLI turn（intent classify／clarify／clarify follow-up／implement 任一），不只 `runs.status ∈ {queued,running}`。

**Rationale**: 今日痛點包含「尚無 running run、intent／clarify 仍在 async」時連打多則 → 多條 `void run*` 並行。僅擋 `queued|running` 不夠（現況 `postMessage` 即如此）。

**Alternatives considered**:
- 只看 project.status — 太粗（awaiting_confirm 閒置時應允許正常對齊補充路徑，但若 clarify agent 正在跑則應入隊）。
- 只看 run status — 漏掉 intent classify。

## 3. 佇列持久化

**Decision**: 待接續跟進以 `relay.json`（或專案 workspace `.relay/steer-queue.json`）持久化，鍵含 `messageId`＋正文＋時間；in-memory 僅作熱路徑快取。優先把「已入時間軸的 message id」當佇列真相來源之一。

**Rationale**: FR／edge：服務重啟後已顯示訊息不得無故消失；implement 可跑很久。純 memory Map 重啟即丟接續觸發。

**Alternatives considered**:
- 僅 memory — 違反重啟 edge case 優先項。
- 只靠 chat_messages 掃描 activity — 可行但接續狀態需明確標記，實作時可二選一；計劃採明確 queue 列＋message activity 標記雙寫以便查詢。

## 4. Drain 策略（多則合併）

**Decision**: 當前回合結束後一次 drain：合併所有 pending 跟進為單一 resume prompt（條列使用者補充），同一 `cursor_chat_id`；階段感知（clarify vs implement vs ready 後迭代）。

**Rationale**: FR-004 要求不丟較早跟進；合併減少連續 spawn 次數與競態。仍是同一 session 連續對話。

**Alternatives considered**:
- 嚴格一則一 resume — 更貼「逐則」，但延遲疊加且易與狀態機打架。
- 永遠新開 chat — 違反 FR-003 同一對話脈絡。

## 5. 與 004 Work Claim 分界

**Decision**: 對話跟進走軟 Steer 佇列；`confirm`／`resume`／`retry` 開工仍走 claim／busy，**不排隊第二次開工**。

**Rationale**: Spec Clarifications 與 FR-007；避免軟 Steer 變成雙重建置。

**Alternatives considered**:
- 確認也排隊 — 違反 004 與本規格窄範圍。

## 6. Cancel 與佇列

**Decision**: Cancel（或 supersede 取消該次建置）時：清空或作廢綁定該 `runId` 的 pending steer；已入時間軸的使用者訊息保留，但標記不再自動推進被取消建置。之後新訊息走 idle／既有規則。

**Rationale**: FR-008／SC-005。

## 7. UI 契約

**Decision**: `POST /messages` 對跟進回 200＋`steered: true`（或等價）；前端不 alert、composer 長任務期間可送；可選白話提示「將在目前步驟後接續」。

**Rationale**: FR-010；現況 `busy` → alert 是痛點。

## 8. 既有程式落點（現況）

| 現況 | 問題 |
|------|------|
| `postMessage` 僅在 `queued\|running` 丟 busy | intent／clarify 並行仍可開 |
| `awaiting_confirm` 下每次補充 `void runClarifyFollowUp` | 無單飛，互搶 |
| `runProjectCursorAttempt` 已綁 `cursor_chat_id` | 接續基礎已有，缺 queue／drain |
| 前端 `busy` 只蓋住 HTTP | 長任務結束後可送，但後端拒或亂并行 |

本功能在此基礎上加：**turn 登記、enqueue、單飛、drain resume**。
