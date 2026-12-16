# Data Model: 工作搶佔與圍欄令牌

**Feature**: 004-work-claim-fencing | **Date**: 2026-12-16

沿用 `relay.json` 根物件；新增陣列。既有 `Run`／`Attempt`／`Project` 欄位語意不變，由 claim 層驅動狀態遷移。

## WorkItem

| Field | Type | Constraints |
|-------|------|-------------|
| id | string (ulid) | 主鍵 |
| project_id | string | 必填；所屬專案 |
| run_id | string | 必填；對應一次邏輯建置 |
| section | string | 本輪僅允許 `"implement"`；預留其他值 |
| status | enum | `open` \| `claimed` \| `done` \| `failed` \| `cancelled` \| `expired` |
| claim_owner | string \| null | 持有者識別（例如 `run:{runId}` 或 worker id） |
| fence | number | 整數 ≥ 0；每次成功搶佔 +1 |
| lease_until | string \| null | ISO 時間；claimed 時必填 |
| attempt_no | number | 對齊當前 Attempt；自動再試時遞增，**不**升 fence |
| created_at | string | ISO |
| updated_at | string | ISO |

**規則**:
- 同一 `(project_id, section)` 在任一時刻最多一個 `status=claimed` 且 `lease_until > now`。
- 成功搶佔：`fence = previousFence + 1`（無則從 1），`status=claimed`。
- 租約過期處理：`claimed` → `expired`（或 `failed` 並同步 Project／Run 可重試）；**不**自動新 claim。
- 取消／supersede：`status=cancelled`，`fence` 仍保留最後值；新 claim 繼續遞增。

## ClaimEvent

| Field | Type | Constraints |
|-------|------|-------------|
| id | string (ulid) | 主鍵 |
| project_id | string | 必填 |
| work_item_id | string \| null | 可空（busy 尚無 item 時可記 project+section） |
| run_id | string \| null | 可選 |
| type | enum | `claimed` \| `busy_rejected` \| `released` \| `invalidated` \| `lease_expired` \| `fence_rejected` |
| fence | number \| null | 相關令牌 |
| detail | string \| null | 短說明（系統側） |
| created_at | string | ISO |

**規則**: 僅系統側查閱；不作為訪客時間軸主內容（FR-010）。

## Run（既有，行為約束）

| Field | 與 claim 關係 |
|-------|----------------|
| id / project_id / status / idempotency_key | 不變；confirm／resume 成功 claim 後才進入 running implement |
| status 終態寫入 | MUST 經 `assertFence` |

## Attempt（既有）

| Field | 與 claim 關係 |
|-------|----------------|
| attempt_no / status | 同 fence 內自動再試；不建立新 WorkItem、不升 fence |

## Project.status（行為）

| 事件 | 預期 |
|------|------|
| claim 成功開始 implement | `running` |
| 終態成功且 fence 有效 | `ready` |
| 終態失敗且 fence 有效 | `failed` |
| 取消且 fence 失效舊寫入 | 維持取消／既有 ready 策略（沿用產品） |
| 租約過期 | 離開卡死 `running` → 可重試（通常 `failed`） |

## 狀態機（WorkItem.section=implement）

```text
open ──claim──► claimed ──success──► done
                  │
                  ├──fail (fence ok)──► failed
                  ├──cancel / supersede──► cancelled
                  └──lease expire──► expired ──manual retry claim──► claimed (fence+1)
```

busy 路徑不改變既有 claimed 列。
