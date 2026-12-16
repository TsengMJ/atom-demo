# Relay — Atoms Demo

構想 → 對話對齊 → 實現 → Preview。產圖正式主路徑為 **Higgsfield**；Hugging Face 僅標示後備。實現層支援自動重試。

## Quick start

```bash
cp .env.example .env
# 本機已登入 Cursor 時直接呼叫 `agent` CLI（不必配 CURSOR_API_KEY）
# 離線 UI demo 才設 RELAY_MOCK_CURSOR=1；產圖 mock：RELAY_MOCK_HF=1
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

見 `specs/002-chat-first-vitality/`（空白態＋意圖判定＋Higgsfield）。驗證步驟：`specs/002-chat-first-vitality/quickstart.md`。

### Higgsfield 就緒自檢

1. Cursor Marketplace：安裝／登入 Higgsfield（互動驗證可選）。
2. Relay 執行主機：安裝 CLI 並登入（若 headless 需要）：
   ```bash
   npm i -g @higgsfield/cli
   higgsfield auth login
   ```
3. 跑：
   ```bash
   bash scripts/higgsfield-smoke.sh
   ```
4. 用 Cursor×Higgsfield 在某專案 `workspaces/*/assets/` 產出**非占位**圖片後：
   ```bash
   bash scripts/higgsfield-smoke.sh --mark-ready
   ```
5. 檢查 `data/asset-pipeline-readiness.json`（或本機 `GET /api/ops/asset-pipeline`）：`ready=true`。未就緒時建置仍可跑，但產圖會標示 mock／後備，**不得**宣稱為 Higgsfield 成功。

## 評測主路徑

1. Projects → New project（中央對話＋建議）  
2. 可先閒聊；送出明確構想或點 starter → Confirm scope  
3. Preview 可互動；Code／Assets 可切換；Share 複製連結  

可選：`RELAY_MOCK_FAIL_FIRST=1` 觀察自動重試。

## 做了／沒做

| 做了 | 沒做（刻意） |
|------|-------------|
| Confirm gate、Mike／Alex 時間軸、意圖判定 | Publish／stage rail |
| 實現自動重試、Higgsfield 主路徑敘事、Preview／Code／Assets | Assets 上傳／播放必做 |
| ChatGPT 式 Home／rail／設定、邀請碼或帳密入場 | 自助註冊／OAuth／SSO |
| Owner／Share 存取、blob Preview 隔離、IP 速率／並發上限 | 正式帳號體系／分散式限流 |

## Spec

- `specs/001-atoms-demo-harness/`
- `specs/002-chat-first-vitality/`
