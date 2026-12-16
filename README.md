# Relay — Atoms Demo

構想 → 對話對齊 → 實現 → Preview。視覺素材走 **免費網路圖／影片**（或 SVG／程式生成）；**不再使用 Higgsfield**。實現層支援自動重試。每專案 Express 使用獨立埠，Preview `/backend` 不會互相撞車。

## Quick start

```bash
cp .env.example .env
# 本機已登入 Cursor 時直接呼叫 `agent` CLI（不必配 CURSOR_API_KEY）
# 離線 UI demo 才設 RELAY_MOCK_CURSOR=1；略過下載改 SVG：RELAY_MOCK_MEDIA=1
pnpm install
make up          # 一次啟動 web + tunnel；若埠／服務已佔用會先停再啟
# make down      # 停止
# make logs      # 跟蹤 .relay/run/*.log
```

本機：`https://localhost:3000`（自簽憑證；`pnpm dev` 已開 HTTPS）  
遠端：`https://atom-demo.youyusi.trade`（Tunnel；設定見 `docs/deploy-tunnel.md`）。

## 003 殼層（ChatGPT 式入口＋入場閘門）

見 `specs/003-relay-shell-v5/`。驗證：`specs/003-relay-shell-v5/quickstart.md`。

### 入場憑證（選用）

設定 `RELAY_AUTH_USERS`（JSON 陣列）後啟用登入閘門；未設定時維持本機 visitor 模式。

```bash
# .env 範例（開發明文；正式請用 passwordHash）
RELAY_AUTH_USERS='[
  {"id":"u_alice","username":"alice","password":"pass-a","displayName":"Alice"},
  {"id":"u_bob","username":"bob","password":"pass-b","displayName":"Bob"},
  {"id":"u_invite","inviteCode":"ROOT-DEMO","displayName":"Invitee"}
]'
# 建議一併設定
# RELAY_AUTH_SECRET=change-me
# RELAY_AUTH_SALT=change-me
```

- 未登入造訪 `/`、`/projects`、`/projects/[id]` → 導向 `/login`
- Sign out → 清 session 回 `/login`
- **Share 例外**：未登入仍可開 `/api/share/:token` 只讀預覽；**不會**因此列出他人專案列表

## 002 迭代

見 `specs/002-chat-first-vitality/`（空白態＋意圖判定＋媒體）。驗證步驟：`specs/002-chat-first-vitality/quickstart.md`。

### 媒體管線（web／code）

建置前會依 starter 類型寫入 `assets/MEDIA_PLAN.json` 並下載免費靜態圖（Landing／訂位另含短影片）；失敗則 SVG／程式占位。Agent prompt 強制綁定這些檔名。`GET /api/ops/asset-pipeline` 的 `provider` 為 `web`（恆可就緒）。

## 評測主路徑

1. Projects → New project（中央對話＋建議）  
2. 可先閒聊；送出明確構想或點 starter → Confirm scope  
3. Preview 可互動；Code／Assets 可切換；Share 複製連結  

可選：`RELAY_MOCK_FAIL_FIRST=1` 觀察自動重試。

## 做了／沒做

| 做了 | 沒做（刻意） |
|------|-------------|
| Confirm gate、Mike／Alex 時間軸、意圖判定 | Publish／stage rail |
| 實現自動重試、web／code 媒體計劃、Preview／Code／Assets、每專案 backend 埠 | Assets 上傳必做；Higgsfield |
| ChatGPT 式 Home／rail／設定、邀請碼或帳密入場 | 自助註冊／OAuth／SSO |
| Owner／Share 存取、blob Preview 隔離、IP 速率／並發上限 | 正式帳號體系／分散式限流 |

## Spec

- `specs/001-atoms-demo-harness/`
- `specs/002-chat-first-vitality/`
