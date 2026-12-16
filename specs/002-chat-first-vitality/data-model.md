# Data Model: Relay 002（增量）

沿用 001 實體；下列為本輪新增或變更欄位。完整 001 模型見 `specs/001-atoms-demo-harness/data-model.md`。

## Entities（變更／新增）

### Project（變更）

| Field | Type | Constraints |
|-------|------|-------------|
| idea | text | 可空；**僅在意圖判定為 `idea`（或使用者顯式確認模糊構想）後更新**，不再由「首則訊息」隱式寫入 |
| status | enum | 同 001；空專案可長期停在 `draft` 直到構想成立 |

### ChatMessage（變更）

| Field | Type | Constraints |
|-------|------|-------------|
| activityJson | json? | 可含 `intent` 活動卡：`{ type: "intent", result, reason?, guide? }` |

### IdeaIntent（邏輯實體／可嵌入 activity 或 StageEvent）

| Field | Type | Constraints |
|-------|------|-------------|
| messageId | string | FK → ChatMessage（user） |
| projectId | string | FK |
| result | enum | `non_idea` \| `ambiguous` \| `idea` |
| reason | string | 簡短可稽核理由（訪客可見可再縮） |
| adoptedIdea | text? | 當 result=`idea` 時採用的構想文字 |
| createdAt | datetime | |

**Transitions**:
- `non_idea` → 無 Project.idea 變更；可再送訊息重新判定
- `ambiguous` → 等待使用者確認／改寫；確認後視同 `idea`
- `idea` → 寫入 Project.idea → 可觸發 decompose Run（既有 confirm 門檻）

### StarterPrompt（靜態設定，可不入 DB）

| Field | Type | Constraints |
|-------|------|-------------|
| id | string | `ecommerce` \| `landing` \| `portfolio` \| `booking` |
| label | string | 短標（chips 顯示） |
| fullText | string | 完整請求句（填入 composer） |
| sortOrder | int | 1–4 |

### Asset（變更）

| Field | Type | Constraints |
|-------|------|-------------|
| source | enum | `higgsfield` \| `huggingface` \| `cursor` \| `user` \| `system` |
| prompt | text? | 產圖提示摘要 |
| mock | boolean? | true 時 MUST 在 UI／稽核標示為 mock／後備，不得宣稱為 Higgsfield 成功 |

### AssetGenerationRequest（邏輯／可落盤於 activity 或表）

| Field | Type | Constraints |
|-------|------|-------------|
| id | string | |
| projectId / runId | string | |
| provider | enum | `higgsfield` \| `huggingface` |
| status | enum | `pending` \| `succeeded` \| `failed` \| `skipped` |
| errorSummary | text? | |
| assetId | string? | 成功時 |

### AssetPipelineReadiness（營運／設定）

| Field | Type | Constraints |
|-------|------|-------------|
| provider | `higgsfield` | 正式宣告用 |
| ready | boolean | 自檢通過才為 true |
| checkedAt | datetime? | |
| detail | string | 未就緒原因或最後成功摘要 |
| path | enum | `headless_cli` \| `cursor_runner` \| `ide_mcp_only` | `ide_mcp_only` **不得**單獨使 ready=true |

## Validation rules

- 空／過短訊息：拒絕送出（沿用／加強），不產生 Intent。
- `non_idea`／`ambiguous`：**禁止** enqueue `initial`／`iterate` decompose（除非之後確認）。
- Starter 點擊不建立訊息列，直至使用者送出。
- Asset.source=`higgsfield` 且 mock≠true 才計入 SC-004「真實內容圖」。

## Relationships

```text
Project 1─* ChatMessage
ChatMessage 1─0..1 IdeaIntent（嵌入或旁表）
Project 1─* Asset
Run 1─* AssetGenerationRequest
AssetPipelineReadiness（單例／環境級，非每專案）
```
