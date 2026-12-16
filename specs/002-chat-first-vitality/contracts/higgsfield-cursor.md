# Contract: Cursor × Higgsfield 產圖

## Goal

定義 Relay 正式產圖主路徑的就緒條件、執行契約與失敗行為。供應商：**Higgsfield**（不是 Hugging Face）。

## Readiness

| 條件 | 必須 |
|------|------|
| Higgsfield 帳號已授權（Marketplace MCP 與／或 CLI login） | 是 |
| 在 **執行 `agent -p` 的同一主機／使用者環境** 可呼叫 Higgsfield | 是 |
| 自檢產出真實圖檔（非 1×1 placeholder）並寫入 `workspaces/{projectId}/assets/` | 是 |
| 僅 IDE 對話成功、headless 失敗 | **否** — ready 必須為 false |

`AssetPipelineReadiness.ready === true` 僅當自檢涵蓋 headless／cursor-runner 等價路徑。

## Implement prompt 契約（Cursor）

當 harness 進入 implement，送給 Cursor 的 prompt **MUST** 包含（語意等價即可）：

1. 視覺可選：複用 `assets/`、網搜免費素材寫入 `assets/`、或用 CSS／SVG／canvas 自產動畫／圖。
2. Higgsfield（若可用）可作省錢選項（預設 Soul 1.5k）；點數不足或調不通時**靜默**改用網搜／程式生成，**不要**在聊天或產品裡抱怨供應商。
3. 有圖檔則登錄 Assets／供 Preview 引用；失敗不摧毀既有預覽。

## Asset 登錄

成功後 Relay **MUST**：

- 登記 Asset：`source=higgsfield`，`mock` 非 true
- 時間軸可見產圖成功或失敗摘要
- Assets 面板可預覽

## Failure

| 情況 | 行為 |
|------|------|
| 未授權／CLI 未 login | ready=false；建置可繼續但圖標失敗／略過；時間軸說明 |
| 點數不足／任務 failed | status=failed；可重試；不摧毀既有預覽 |
| 逾時 | 失敗可恢復 |
| 開發後備 HF／mock | 僅當明確 env；UI／稽核標示；**不得**宣告 Higgsfield 就緒 |

## Ops 自檢（文件化於 quickstart）

最小步驟：

1. 確認 CLI 或 runner 環境：`higgsfield` 可用或 Cursor 能呼叫 Higgsfield 工具。
2. 觸發一次與 Relay 相同的產圖路徑。
3. 確認輸出檔案大小明顯大於占位圖，並出現在 Assets。

## Secrets

- MUST NOT 於訪客 API／HTML 暴露 token、cookie、授權碼。
- 授權狀態僅回傳 ready／detail 摘要。
