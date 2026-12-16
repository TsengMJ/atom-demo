# Research: Relay 002

## 1. 空專案 ChatGPT 式空白態

**Decision**: 當專案尚無 `role=user` 訊息時，工作區渲染**整頁置中** composer＋4 starters＋克制插畫；隱藏／不渲染雙欄 Preview 為首屏主內容。一旦有使用者訊息或進入 `awaiting_confirm`／`running`／`ready`，切回 001 左對話／右主面板。

**Rationale**: 對齊澄清 Q1 與業界 use-case prompt suggestions；直接消除「Preview empty」冷場。

**Alternatives considered**:
- 雙欄但左側置中 → 右側空 Preview 仍搶視線，否決。
- 僅儀表板中央對話再建專案 → 改變 001「新建即進工作區」慣例，範圍更大，否決。

## 2. Starter 點擊行為與文案

**Decision**: 點擊只 `setComposerValue(starter.fullText)`，不呼叫 send。四則固定類型：電商商品頁、Landing Page、作品集、預約／表單；繁中完整請求句，可含少量英文專有詞。

**Rationale**: 澄清 Q2；NN/g／v0 慣例「可編輯再送」降低誤觸建置。

**Alternatives considered**: 一鍵送出（Q2-B）— 學習成本低但誤觸高，已否決。

## 3. 構想意圖判定

**Decision**: 新增 `classifyIdeaIntent(message, projectContext)`：

| 結果 | 行為 |
|------|------|
| `non_idea` | Mike／Alex 模板引導；不寫入 idea、不 enqueue decompose |
| `ambiguous` | 追問「是否以此作為要做的應用？」；確認前不 Run |
| `idea` | 更新 `Project.idea`，走既有拆解→確認→實現 |

規則優先（長度、問候／能力詢問黑名單、建置動詞／物件白名單、已有 idea 時的 iterate vs chat 啟發式）。模糊落入 `ambiguous`。時間軸寫入 `intent` 活動卡（可稽核）。

**Rationale**: Spec 允許規則＋LLM 混合；demo 需可測、低延遲；澄清 Q3 要求角色引導。

**Alternatives considered**:
- 維持首則＝idea — 明確違反 FR-001。
- 每則都呼叫 Cursor 分類 — 慢、貴、難測；列為可選後續。

## 4. Cursor × Higgsfield（Relay 實際路徑）

**Decision**:
1. **正式產圖主路徑** = Cursor 執行層使用 Higgsfield（非 HF Inference 直呼）。
2. **雙軌配置文件**：
   - **互動 IDE**：Marketplace plugin／MCP 登入（營運者本機驗證用）。
   - **Relay headless**：Mac Mini 上安裝並登入 `@higgsfield/cli`（及 skills，若需要），並在 implement prompt 中明確要求「用 Higgsfield 產圖 → 存到 `assets/`」。
3. **就緒自檢**必須走 `packages/cursor-runner` 同等呼叫（或同一 host 的 CLI 產圖＋寫入 workspace），不得只靠 IDE 對話成功。
4. Asset.`source` 新增／使用 `higgsfield`；成功圖進 Assets＋Preview 引用。
5. HF 路徑改為 `RELAY_ASSET_PROVIDER=huggingface|higgsfield` 可選後備，預設文件與 UI 敘事以 higgsfield 為準；mock 必須標示。

**Rationale**: Spec FR-010／edge case 明確：僅 IDE MCP 而 headless 失敗 = 未就緒。Higgsfield 官方對 agent 類環境推薦 CLI＋skills；Cursor Marketplace 適合互動。`agent -p` 繼承 `process.env`，CLI 若已 login 於該使用者環境即可被 prompt 驅動。

**Alternatives considered**:
- 只接 IDE MCP、不管 headless — 違反 spec。
- 繼續 HF 當正式主路徑 — 使用者已更正為 Higgsfield。
- Harness 直接 HTTP 打 Higgsfield（若無公開簡單 API key 模式）— 官方強調 agent／MCP／CLI OAuth，不採自行逆工程。

## 5. 殼層活力插畫

**Decision**: `public/empty/` 放置 1–2 張灰階／低對比 SVG（中央空白態 hero 點綴＋Preview／Assets 空狀態小圖）。不引入高飽和插畫系統。

**Rationale**: 澄清 Q5-B；滿足 SC-008 且不破壞 FR-014／001 灰白調。

**Alternatives considered**: 只做生成應用內圖片 — 不滿足 Q5；重做整站視覺 — out of scope。

## 6. 與 001 相容

**Decision**: 不改拆解確認 modal、SSE 事件模型核心、多專案隔離、Cursor retry。僅改 messages 入口行為、空態 UI、產圖供應商與 prompt／文件。

**Rationale**: US7／FR-017。
