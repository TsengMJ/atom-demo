# Contract: Shell UX（產品行為契約）

對齊 Prototype v5.3 與 spec；**行為以真實 API 為準**。

## 導覽

| 動作 | 結果 |
|------|------|
| 已登入開 `/` | Home：側欄＋中央建議／composer |
| 點 starter | 填入 composer，不送出 |
| Home 送出 | 「正在建立」過渡 → 建立專案 → `/projects/:id` 且首則訊息存在 |
| 側欄 New project | `/` ＋ focus composer |
| 側欄點專案 | `/projects/:id` |
| 「全部專案」 | `/projects` 總覽 |
| Sign out | 清 session → `/login` |

## 側欄

- 展開：標題、狀態點、meta；作用中高亮
- 收合 rail：狀態點／icon；hover／focus tip **主文＝專案名稱**
- 工作區預設收合；偏好本機記憶
- 展開時 failed／cancelled／draft：快捷 Retry／Delete（刪除需確認）

## 工作區頂欄

- 白話狀態 pill＋下一步文案（非只顯示 raw status）
- Share：真實 share URL＋「連結已複製」回饋（可含預覽字串）
- 保留：Rename、Delete、Cancel、Retry、assets ready 提示

## 情境 chips

| 狀態 | chips 取向 |
|------|------------|
| awaiting_confirm | 對齊快速回覆＋確認開始建置 |
| ready | 迭代建議（填入不送出） |
| failed | Retry／簡化方向 |
| 偏好關閉 showChips | 隱藏 chips；主 CTA 仍可達 |

## 主面板記憶

- 每專案記住 preview｜code｜assets
- autoPreview 開啟且建置變 ready 時，若在 code／assets → 切 preview

## 設定 sheet

- Settings／Preferences／Appearance 三頁
- Appearance：Light／Dark／System 皆可用
- Save 寫本機並即時套用

## 不回歸（摘要）

SSE、intent confirm、scope confirm、Cancel／Retry、FileTree+Save、Preview Web/Mobile/Reload、Assets 篩選、分割線寬度、IME 不誤送、busy 禁用——見 spec 附錄完整清單。
