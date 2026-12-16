# Data Model: Relay

## Entities

### Project
| Field | Type | Constraints |
|-------|------|-------------|
| id | string (ulid) | PK |
| title | string | 可從構想截斷；可空至首則訊息後更新 |
| idea | text | 原始構想；新建可先空 |
| status | enum | `draft` \| `awaiting_confirm` \| `running` \| `ready` \| `failed` |
| shareToken | string | 唯一；用於 Share 連結 |
| workspacePath | string | 相對 `workspaces/{id}` |
| createdAt / updatedAt | datetime | |

### Run
| Field | Type | Constraints |
|-------|------|-------------|
| id | string | PK |
| projectId | string | FK → Project |
| trigger | enum | `initial` \| `iterate` \| `manual_retry` |
| status | enum | `queued` \| `running` \| `awaiting_confirm` \| `succeeded` \| `failed` \| `cancelled` |
| idempotencyKey | string | 同專案去重進行中請求 |
| currentStage | enum | `clarify` \| `decompose` \| `confirm` \| `implement` \| `polish` \| `done` |
| errorSummary | text? | 失敗時可讀摘要 |
| createdAt / finishedAt | datetime? | |

### StageEvent
| Field | Type | Constraints |
|-------|------|-------------|
| id | string | PK |
| runId | string | FK |
| stage | enum | 同上 |
| status | enum | `started` \| `succeeded` \| `failed` \| `skipped` |
| summary | text | 訪客可見說明 |
| persona | enum | `mike` \| `alex` \| `system` |
| createdAt | datetime | |

### ChatMessage
| Field | Type | Constraints |
|-------|------|-------------|
| id | string | PK |
| projectId | string | FK |
| runId | string? | 可關聯 |
| role | enum | `user` \| `mike` \| `alex` \| `system` |
| body | text | |
| activityJson | json? | 時間軸步驟／動作卡結構 |
| createdAt | datetime | |

### Attempt（Cursor 呼叫嘗試）
| Field | Type | Constraints |
|-------|------|-------------|
| id | string | PK |
| runId | string | FK |
| attemptNo | int | 從 1 起 |
| status | enum | `running` \| `succeeded` \| `failed_retryable` \| `failed_final` \| `killed_timeout` \| `killed_heartbeat` |
| exitCode | int? | |
| errorClass | enum? | `network` \| `timeout` \| `heartbeat` \| `crash` \| `unknown` |
| startedAt / finishedAt | datetime | |
| heartbeatAt | datetime? | 最後進度時間 |

### Artifact
| Field | Type | Constraints |
|-------|------|-------------|
| id | string | PK |
| projectId / runId | string | |
| kind | enum | `scope` \| `code_tree` \| `report` \| `other` |
| pathOrRef | string | |
| createdAt | datetime | |

### Asset
| Field | Type | Constraints |
|-------|------|-------------|
| id | string | PK |
| projectId | string | FK |
| filename | string | |
| mediaType | enum | `image` \| `video` \| `audio` \| `other` |
| source | enum | `huggingface` \| `cursor` \| `user` \| `system` |
| prompt | text? | HF 產圖時保留 |
| path | string | workspace 相對路徑 |
| createdAt | datetime | |

### PreviewAppData
| Field | Type | Constraints |
|-------|------|-------------|
| projectId | string | PK/FK |
| payloadJson | json | 生成應用業務資料（如 todos） |
| updatedAt | datetime | |

## State transitions

### Project.status
`draft` → `awaiting_confirm` → `running` → `ready`｜`failed`  
`ready` → `running`（迭代）  
`failed` → `running`（手動重試）

### Run + Attempt
Run `running` 時可有多個 Attempt 序號遞增；僅一個 Attempt `running`。  
Attempt `failed_retryable` → 自動新 Attempt；`failed_final` → Run `failed`。

## Validation rules

- 構想送出：trim 後長度 ≥ 可配置最小值（如 8）
- 同 `projectId` + 進行中 Run：新 iterate 入佇列或拒絕並提示（FR-010）
- `shareToken` 全域唯一
- Asset `filename` 在專案內唯一
