# Contract: Auth HTTP API

## POST `/api/auth/login`

**Body**（擇一）:

```json
{ "inviteCode": "string" }
```

或

```json
{ "username": "string", "password": "string" }
```

**Success 200**:

```json
{
  "user": { "id": "string", "displayName": "string", "accountLabel": "string" }
}
```

Set-Cookie: session（HttpOnly, SameSite=Lax, Path=/；正式環境 Secure）。

**Error**:
- 400 `invalid_body`
- 401 `invalid_credentials` — 不區分「無此使用者／密碼錯」細節到可枚舉程度以外

## POST `/api/auth/logout`

**Success 200**: `{ "ok": true }`；清除 session cookie。

## GET `/api/auth/me`

**Success 200**（已登入）: 同 login 之 `user`  
**401**: 未登入

## 閘門行為（頁面／API）

| 資源 | 未登入 |
|------|--------|
| `/login` | 可開 |
| `/`, `/projects`, `/projects/:id`（寫入體驗） | 導向 `/login` |
| `POST /api/projects`、訊息、files 寫入等 | 401 |
| `GET` 分享讀取（既有 share） | 允許既有只讀例外 |
| `GET /api/projects` 列表 | 401 或空且需登入（必須登入） |

## 隔離

登入後 `GET /api/projects` 僅回 `owner == session.userId` 的專案。
