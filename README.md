# Relay — Atoms Demo（Cursor Harness）

Harness 編排構想→拆解確認→Cursor 實現→Preview；**不自建 agent**，實現層呼叫 Cursor CLI（`agent -p --force`），並支援網路／心跳失敗**自動重試**與 Hugging Face 產圖（預設 `FLUX.1-schnell`）。

## Quick start

```bash
cp .env.example .env
# 無金鑰可設：RELAY_MOCK_CURSOR=1 / RELAY_MOCK_HF=1
pnpm install
pnpm --filter @relay/web dev
```

本機：`https://localhost:3000`（自簽憑證；`pnpm dev` 已開 HTTPS）  
遠端：`https://atom-demo.youyusi.trade`（Tunnel；設定見 `docs/deploy-tunnel.md`）。

## 評測主路徑

1. Projects → New project  
2. 送出首則構想  
3. Confirm scope  
4. Preview 可互動；Code／Assets 可切換；Share 複製連結  

可選：`RELAY_MOCK_FAIL_FIRST=1` 觀察自動重試。

## 做了／沒做

| 做了 | 沒做（刻意） |
|------|-------------|
| 無邀請碼主路徑、Confirm gate、Mike／Alex 時間軸 | 邀請碼／Publish／stage rail |
| Cursor runner＋自動重試、HF assets、Preview／Code／Assets | Assets 上傳／播放必做 |
| Share token、Tunnel 操作文件、JSON 持久化 | 多租戶帳號／訪客 session 隔離 |

## Spec

見 `specs/001-atoms-demo-harness/`；驗證紀錄 `docs/validation-notes.md`。
