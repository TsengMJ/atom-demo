# Research: 工作搶佔與圍欄令牌

**Feature**: 004-work-claim-fencing | **Date**: 2026-12-16

## R1 — 持久化 CAS 載體

**Decision**: 繼續使用 `data/relay.json` + `withDb`；所有 claim／fence／invalidate／expire 必須在**單一** `withDb` 回呼內完成條件更新。

**Rationale**: 現有 Relay 已依賴此模型；單 Node 行程下足夠 demo；引入 SQLite／Redis 超出本輪範圍且非 spec 要求。

**Alternatives considered**:
- better-sqlite3 事務 — 更強原子性，但遷移成本高，延後。
- 外部分散式鎖 — spec 非目標。

## R2 — Hot-bit claim 語意

**Decision**: `claim(projectId, section="implement")`：若無有效 claimed（或租約已過期且本次請求為合法 retry／resume／confirm 路徑），則 `fence += 1`、設 owner、設 `lease_until`、status=`claimed`；否則回傳 busy。

**Rationale**: 對齊業界 CAS claim；澄清要求租約過期後**不自動**開工，故過期狀態先轉「可重試」，真正新 fence 僅在訪客顯式操作時發出。

**Alternatives considered**:
- 過期即背景自動 claim — 違反 Clarification Q1。
- 僅記憶體 mutex — 無法擋晚到寫入與重啟。

## R3 — Fencing 保護範圍

**Decision**: `assertFence` 必包：Run／Project 終態（succeeded／failed／cancelled 結案）、ready、預覽就緒宣告、成功／失敗結案文案更新。進行中 steps／heartbeat 在 fence 仍匹配時可寫；fence 失效後忽略終態類提交並記 `claim_event` `fence_rejected`。

**Rationale**: Clarification Q2 選項 B。

**Alternatives considered**:
- 僅終態 — 結案文案／ready 仍可能幽靈成功感。
- 每步進度都硬拒 — 取消後殘留進度更新變嘈雜，且非訪客價值。

## R4 — 與 cursor-runner auto-retry 分界

**Decision**: `runWithRetry` 內 attempt 共用同一 fence；不在每次 attempt 升 fence。取消／resume／新 claim 才升 fence。

**Rationale**: Spec：同一執行權內暫態失敗自動再試不換令牌；人工重試才新執行權。

**Alternatives considered**:
- 每 attempt 新 fence — 與「同持有權」矛盾，且使進度難關聯。

## R5 — 租約時長與過期行為

**Decision**: 預設租約 = `max(heartbeatTimeoutMs * 2, 3 * 60_000)`（可環境變數覆蓋，例如 `RELAY_WORK_LEASE_MS`）。持有中於 attempt／heartbeat 邊界續約。過期掃描（請求邊界或輕量定時）：將 WorkItem／對應 Run／Project 轉為可重試失敗態（對齊現有 `failed`＋可 Retry UI），**不**呼叫 implement。

**Rationale**: 覆蓋正常掛起偵測窗口；滿足 SC-004 手動一鍵重試；避免無人自動重開。

**Alternatives considered**:
- 固定 60s — 對長 Cursor 建置偏短，誤過期多。
- 過期自動再搶 — 違反澄清。

## R6 — 移除 confirmLocks

**Decision**: 以 durable claim 取代 `confirmLocks` Set；API 層統一 `code: "busy"` + HTTP 409。

**Rationale**: Clarification Q3；與 messages 路徑既有 busy 一致。

## R7 — 稽核可見性

**Decision**: `claim_events` 陣列持久化；不透過訪客 SSE 發技術搶佔事件。忙碌時 API／既有白話狀態即可。

**Rationale**: Clarification Q4。

## R8 — Section 範圍

**Decision**: 本輪只建立／claim `section: "implement"`；型別預留字串枚舉，其他 section 不實作。

**Rationale**: Clarification Q5／FR-012。
