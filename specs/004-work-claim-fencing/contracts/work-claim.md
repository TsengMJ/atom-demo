# Contract: Work Claim + Fencing

**Feature**: 004-work-claim-fencing | **Date**: 2026-12-16

## 內部 API（harness）

### `claimImplement(projectId, runId, owner): { ok: true, workItemId, fence } | { ok: false, code: "busy" }`

- 單一 `withDb` 交易。
- 若存在同專案 `section=implement` 且 `status=claimed` 且 `lease_until > now` → `busy`（不修改狀態）。
- 若租約已過期：先標記 `lease_expired` 事件與 item `expired`／對應可重試專案態，**本函式若由 expire 掃描呼叫則不 claim**；僅當呼叫端是訪客 confirm／retry／resume 時才允許新 claim（`fence+1`）。
- 成功：寫 `ClaimEvent` type=`claimed`。

### `assertFence(workItemId, fence): boolean`

- `work_item.id` 匹配且 `fence` 等於當前且 `status=claimed`（或允許終態提交當下仍為 claimed→轉 done／failed 的同一交易）→ true。
- 否則 false，並寫 `ClaimEvent` type=`fence_rejected`（若尚未記過同提交）。

### `invalidateClaim(projectId, reason): void`

- 取消／supersede／新 resume：將當前 implement claimed item 標 `cancelled`（或等價），寫 `invalidated`；後續舊 fence 提交失敗。

### `expireStaleClaims(now?): { expired: number }`

- 掃描過期 claimed → expired＋專案可重試；寫 `lease_expired`；**禁止**自動 `implementWithCursor`。

### `renewLease(workItemId, fence): boolean`

- 僅當 fence 匹配且仍 claimed 時延長 `lease_until`。

## HTTP 行為（既有路由語意強化）

| Route | 成功 | 忙碌／衝突 |
|-------|------|------------|
| `POST /api/projects/:id/confirm` | 200 + runId；已 claim | **409** `{ error: { code: "busy", message } }` 不排隊 |
| `POST /api/projects/:id/retry` | 200；新 claim | 進行中未過期 → **409 busy**；租約已過期後允許 |
| Cancel | 200；invalidate | — |

訊息路徑既有 `busy` 保持。

**禁止**:
- 第二次 confirm 靜默 200 重放「成功開工」。
- 將 `claimed`／`fence_rejected` 等以訪客可見技術 SSE 為主時間軸內容。

## 訪客可見

- 白話狀態／錯誤：「建置已在進行」類（可沿用 shell-copy／既有文案）。
- 自動重試提示維持既有 attempt 氣泡行為（同 fence）。
