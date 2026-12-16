# Quickstart 驗證：003 Relay Shell v5

## 前置

1. 設定至少兩組憑證（範例，實作鍵名以 `apps/web` 文件為準）：

```bash
export RELAY_AUTH_USERS='[
  {"id":"u_alice","username":"alice","password":"pass-a","displayName":"Alice"},
  {"id":"u_bob","username":"bob","password":"pass-b","displayName":"Bob"},
  {"id":"u_invite","inviteCode":"ROOT-DEMO","displayName":"Invitee"}
]'
```

（正式應使用雜湊；開發可暫明文並於文件標明。）

2. 啟動既有 web 應用（依 repo README）。

## 場景 A — 入場／登出／隔離

1. 無 cookie 開根路徑 → 應到 `/login`，不可見專案。
2. 用 alice 登入 → Home。
3. Home 送出一句建置請求 → 過渡 → 工作區有該訊息。
4. Sign out → `/login`；直接開 `/projects/...` 應被擋回登入。
5. 用 bob 登入 → 側欄**沒有** alice 的專案。
6. 邀請碼 `ROOT-DEMO` 可入場。

## 場景 B — 殼層

1. 工作區側欄預設 rail；hover 專案見**名稱** tip。
2. 展開側欄 → New project → 回到 Home 且輸入框聚焦。
3. 開「全部專案」→ 可見列表／卡片並可點進。
4. 切 Preview／Code 後換專案再回來 → 面板記憶正確。
5. Appearance 切 Dark／System → 介面可讀；重新整理偏好仍在。

## 場景 C — 不回歸主路徑

1. Starter → 對齊 → 確認建置 → Ready。
2. Share → toast 已複製；新視窗開啟真實分享內容。
3. Code 改檔 Save → Preview 更新。
4. Assets 篩選可見真實項（若有）。
5. Cancel／Retry／刪除／重新命名行為與改版前一致。
6. 白话狀態在 awaiting_confirm／running／failed 可讀，且有下一步／chips。

## 場景 D — Share 例外（若保留）

1. 登出後開只讀分享連結 → 依文件：可預覽或要求登入；**不得**因此列出他人專案。

## 工作區不回歸勾選（spec 附錄）

手動跑通時勾選：

- [ ] 1. Home／空白態 starter 點選僅填入
- [ ] 2. 意圖確認（模糊構想 CTA）
- [ ] 3. 範圍確認後建置
- [ ] 4. SSE／多角色訊息與活動 steps
- [ ] 5. Cancel
- [ ] 6. Retry
- [ ] 7. 刪除專案
- [ ] 8. 重新命名
- [ ] 9. Share 真實 URL＋toast
- [ ] 10. Preview Web／Mobile／Reload
- [ ] 11. Code FileTree＋Save
- [ ] 12. Assets 篩選
- [ ] 13. 分割線寬度記憶
- [ ] 14. IME 不誤送／busy 禁用
- [ ] 15. Owner 隔離＋share 只讀例外
