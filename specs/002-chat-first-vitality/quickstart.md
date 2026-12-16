# Quickstart / Validation: Relay 002

## Prerequisites

- 001 主路徑可跑（`apps/web` dev 或部署實例）
- Node 22＋既有 monorepo install
- （產圖正式驗收）同一執行主機已完成 Higgsfield 授權（見下方自檢）

## 1. 空白態（US1／SC-001／SC-008）

1. 開啟 Demo → New project。
2. **預期**：整頁置中輸入框；3–4 則建議；可見克制插畫；**沒有**「Preview empty」當首屏主訊息。
3. 點一則建議 → 全文進輸入框，**未**自動送出。
4. 編輯後送出 → 進入意圖／拆解流程；版面可回雙欄。

## 2. 非構想首則（US2／SC-002）

1. 新空專案，送出：`你好，你可以做什麼？`
2. **預期**：Mike／Alex 引導回應；**無**拆解 confirm modal；`idea` 仍空；無 implement Run。
3. 再送出一則明確建置請求（或 starter 全文）→ 可進入拆解確認。

## 3. Starter → 主路徑（US5／US7／SC-003／SC-007）

1. 選「電商」或「Landing」建議 → 送出 → 確認 scope → 等待實現。
2. **預期**：Preview 可互動；資料可 refresh 後仍在（沿用 001）。

## 4. Higgsfield 就緒自檢（US3／SC-005）

依 README 最新步驟（摘要）：

1. Cursor Marketplace：Higgsfield 已 Add 並登入（互動驗證可選）。
2. Relay 主機：安裝並 `higgsfield auth login`（或文件指定等價），確保 `agent -p` 環境可見。
3. 跑文件中的「產圖自檢」指令／腳本（MUST 使用 cursor-runner 或同 host CLI 路徑）。
4. **預期**：`workspaces/.../assets/` 出現真實圖；Asset `source=higgsfield`；`ready=true`。
5. 未配置時：**預期** ready=false 或自檢失敗訊息；不得靜默 1×1 冒充成功。

## 5. 含圖 Preview／Assets（US4／SC-004）

1. 在 ready=true 下跑電商或 Landing starter 至完成。
2. **預期**：Preview 至少一張可見內容圖；Assets 可找到對應項。

## 6. 失敗可恢復（US6／SC-006）

1. 斷開 Higgsfield 或耗盡點數後觸發需圖建置。
2. **預期**：時間軸失敗摘要；既有成功預覽仍可開；可重試或略過。

## 7. 回歸腳本清單

- [ ] 空專案空白態＋插畫
- [ ] 建議填入不送出
- [ ] 問候不觸發 Run
- [ ] 明確構想 → confirm → Preview
- [ ] Higgsfield 自檢
- [ ] 含圖示範 Assets
- [ ] HF／mock 後備若啟用有標示
