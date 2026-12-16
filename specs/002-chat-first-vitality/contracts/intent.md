# Contract: Idea Intent Classifier

## Function

`classifyIdeaIntent(input) → IdeaIntentResult`

### Input

| Field | Type | Notes |
|-------|------|-------|
| text | string | 已 trim 的使用者訊息 |
| hasIdea | boolean | 專案是否已有非空 idea |
| status | string | Project.status |
| localeHint | `zh` \| `en` \| `mixed` | 可選 |

### Output

```ts
type IdeaIntentResult = {
  result: "non_idea" | "ambiguous" | "idea";
  reason: string;
  replyPersona: "mike" | "alex";
  replyBody: string; // 非 idea 時必填引導文；idea 時可空（由 harness 接續）
};
```

## Classification rules（最低要求，可擴充）

### → `non_idea`（示例，非穷舉）

- 純問候：你好、hi、hello、hey
- 能力詢問：你可以做什麼、what can you do、help
- 過短無建置語義：嗯、測試、ok（且無物件）
- 明確「先不要做／只是問問」

### → `idea`

- 含可建置目標＋動作／成品類型：做／實現／做一個／build／create＋（頁／網站／app／商店／作品集／預約…）
- 來自 starter `fullText` 的完整句（送出後）
- 已有 idea 且訊息為明確變更請求 → 仍可為 `idea`（trigger=`iterate`），由既有 iterate 路徑處理

### → `ambiguous`

- 有名詞但缺動作（「電商」單獨一字）
- 混合閒聊與模糊願望，規則信心不足

## Guarantees

1. `non_idea` / `ambiguous` **MUST NOT** 更新 `Project.idea` 或 enqueue decompose。
2. `replyBody` 對 `non_idea`／`ambiguous` **MUST** 非空且角色化。
3. 判定結果 **MUST** 可寫入時間軸／activity（稽核）。
4. 純函式可單測；不依賴網路（規則路徑）。

## Non-goals

- 不保證多輪複雜對話理解（可後續加 LLM）。
- 不替代拆解確認 modal。
