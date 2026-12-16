# Quickstart / Validation Guide: Relay

## Prerequisites

- macOS（Mac Mini）、Node 22+、已安裝 Cursor Agent CLI（`agent`）
- 環境變數：`CURSOR_API_KEY`、`HF_TOKEN`（Hugging Face）、可選 `TUNNEL_*`
- 自有 domain 已可交由 Cloudflare Tunnel（見交付說明）

## Setup

```bash
# 於 repo root
cp .env.example .env   # 填入金鑰
pnpm install           # 或 npm/yarn，以實作為準
pnpm db:migrate
pnpm dev               # Relay @ localhost:3000
```

另開終端（生產評測）：

```bash
cloudflared tunnel run relay-demo
```

## Validation scenarios

### V1 — 主路徑（SC-001／US1）

1. 開啟 `/` → Projects → New project（建立空專案並進入工作區，尚未開始 Run）  
2. 在工作區送出**首則**構想（中文一句話待辦板）→ 此時才觸發 Run  
3. 等待 Mike 拆解 → Confirm modal → Confirm  
4. 觀察 Alex／時間軸進度 → Preview 可新增／勾選待辦  
5. 重新整理頁面 → 待辦仍在（US2）

**期望**: 全程無需邀請碼；無 stage rail；有多角色訊息；建專案當下不自動跑 Cursor。

### V2 — Cursor 自動重試（FR-009a）

1. 注入／模擬網路失敗或暫停心跳（測試 hook 或斷網）  
2. 觀察 SSE／時間軸出現「自動重試 #2」類事件  
3. 恢復後 Run 成功或耗盡後失敗＋手動 Retry

**期望**: 不靜默卡死超過心跳閾值而無事件。

### V3 — 迭代與 Code Save（US3／FR-005a）

1. 建議 chip 或輸入「加上到期日」  
2. 完成後 Preview 更新  
3. Code 面板改 `store.ts` → Save → Preview 自動刷新

### V4 — Assets + HF（FR-009b）

1. 要求生成「產品 logo」  
2. Assets → Images 出現檔案，`source=huggingface`  
3. 模擬 HF 失敗 → 可見失敗事件，非關鍵時不鎖死整輪

### V5 — 多專案（US7）

1. 再建一專案 → 回 Projects → 切換 → 狀態不串資料

### V6 — Share／遠端（US4）

1. Share 複製連結 → 另一瀏覽器開啟可進入  
2. 經 domain HTTPS 訪問主路徑

## Non-goals to verify absent

- 無邀請碼閘門  
- 無 Publish 按鈕（或隱藏）  
- 無獨立 stage rail pills  
