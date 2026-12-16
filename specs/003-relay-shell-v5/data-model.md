# Data Model: 003 Relay Shell v5

## AccessCredential（設定／env，非使用者自助寫入）

| Field | Type | Constraints | Notes |
|-------|------|-------------|-------|
| id | string | required, unique | 穩定 userId；寫入專案 owner |
| username | string \| null | 與 inviteCode 至少一組有效 | 帳密模式 |
| passwordHash | string \| null | 帳密模式必填 | 不可回傳客戶端 |
| inviteCode | string \| null | 邀請碼模式 | 可比對雜湊或常數時間比對 |
| displayName | string \| null | optional | 預設顯示名 |

**Validation**: 每筆至少能以「inviteCode」或「username+password」其中一條路徑驗證成功。

## Session

| Field | Type | Constraints | Notes |
|-------|------|-------------|-------|
| userId | string | required | 對應 AccessCredential.id |
| issuedAt | number | required | epoch ms |
| expiresAt | number | required | 滑動或固定過期 |

**Storage**: HttpOnly cookie（例如 `relay_session`），Signed／加密 payload 或 server-side session id。

**Lifecycle**: login 建立 → 請求攜帶 → logout／過期銷毀 → 回 `/login`。

## UserProfile（呈現）

| Field | Type | Constraints | Notes |
|-------|------|-------------|-------|
| userId | string | required | |
| displayName | string | max 40 | Settings 可改；可另存本機 overlay |
| accountLabel | string | readonly | username 或「邀請使用者」 |

## Project（既有＋owner 語意）

沿用既有專案欄位；關鍵：

| Field | Type | Constraints | Notes |
|-------|------|-------------|-------|
| id | string | required | |
| title | string | max 80 | |
| status | enum | draft／awaiting_confirm／running／verifying／ready／failed／cancelled… | 既有狀態機 |
| owner_visitor_id | string \| null | 登入後新建必填＝session.userId | 語意＝owner user id |
| share_token | string | required | 只讀分享 |
| updated_at | string | required | |

**Isolation**: `listProjects(userId)` 僅回該 owner；跨使用者 403。

## ShellPreferences（本機）

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| railDefault | boolean | true | 工作區預設收合 |
| collapse.home | boolean | false | |
| collapse.ws | boolean | true | |
| enterToSend | boolean | true | |
| showChips | boolean | true | |
| autoPreview | boolean | true | |
| theme | light\|dark\|system | light | |
| density | comfy\|compact | comfy | |
| chatWidth | number | 340 | 240–720 |
| displayName | string | from credential | optional overlay |
| lang | string | zh-Hant | |
| panels | Record\<projectId, preview\|code\|assets\> | {} | 每專案主面板 |

## StatusCopy（衍生，非持久）

機器狀態 → `{ label: 白話, next: 下一步 }`；見 `status-copy` 模組。涵蓋 verifying／auto-retry 歸入「建置中」類。

## Relationships

```text
AccessCredential 1 ─── 1 Session (active)
AccessCredential 1 ─── * Project (owner)
Project 1 ─── * Message (既有)
Browser 1 ─── 1 ShellPreferences (local)
```
