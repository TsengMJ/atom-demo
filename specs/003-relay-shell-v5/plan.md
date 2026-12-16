# Implementation Plan: Relay 003 — ChatGPT 式殼層 v5＋入場閘門

**Branch**: `003-relay-shell-v5` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-relay-shell-v5/spec.md`（create-plan：向上相容於已澄清之 003 spec；Prototype `prototypes/relay-ux-v5.html` 為 UX 參考，行為以現有 `apps/web` 為不回歸底線）。

## Summary

把 Relay 從「卡片 Dashboard → 進工作區」改為 **入場閘門 → 側欄殼層＋Home 對話開專案 → 工作區（預設收合 rail）**，並交付 Settings／Preferences／Appearance（含 Light／Dark／System）、白話狀態與情境 chips、本機偏好記憶。工作區既有主路徑（意圖、SSE、Cancel／Retry、Preview／Code／Assets、真實 Share）**必須不回歸**。對外以預發**邀請碼或帳密**入場，一憑證一使用者；Sign out 回入場畫面。

## Technical Context

**Language/Version**: TypeScript 5.x / Node.js 22 LTS（沿用）

**Primary Dependencies**: Next.js App Router + React；既有 harness／專案 API；新增 session 認證（HttpOnly cookie）；本機 `localStorage` 殼層偏好；CSS 變數主題

**Storage**: 既有 JSON／檔案 store；憑證清單來自部署環境變數（或本機設定檔，不進 git 密文）；工作階段 cookie；專案 `owner_*` 綁定穩定 user id；殼層偏好僅瀏覽器本機

**Testing**: Vitest（auth 驗證、偏好讀寫、狀態白話對照、panel 記憶）；手動 quickstart：入場／登出、Home 開專案、rail hover、工作區主路徑回歸、主題切換、全部專案次要入口

**Target Platform**: macOS 伺服器；現代桌面瀏覽器（評審主路徑）

**Project Type**: Web application（既有 monorepo 增量）

**Performance Goals**: 已登入 Home 可互動 <1s；專案切換不出現過期回應覆寫；rail tip 無可見延遲感（≤100ms 顯示）

**Constraints**: 不做自助註冊／OAuth；不重寫 Agent／Higgsfield 管線；不把 Prototype 假計時器／假 share 網域當契約；秘密不進前端／git；灰白極簡＋可讀 Dark 主題

**Scale/Scope**: 有限預發帳號（個位數～十數）；殼層 UI 重構＋auth 閘門；不新建協作／計費

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution 仍為範本占位。務實閘門：

- [x] 規格驅動：對齊 003 FR／US0–7／SC（含入場與不回歸附錄）
- [x] 可測試：入場、Home、rail、設定、主題、工作區回歸皆有驗證入口
- [x] 簡單優先：沿用 Next／既有 API；auth 採預發憑證＋session，不引入 IdP
- [x] 秘密不進前端／不進 git（憑證僅 env／本機忽略檔）

**Post-design re-check**: 通過（見 research／data-model／contracts／quickstart）。

## Project Structure

### Documentation (this feature)

```text
specs/003-relay-shell-v5/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-auth.md
│   └── shell-ux.md
└── tasks.md
```

### Source Code (repository root — incremental)

```text
apps/web/
  src/app/
    page.tsx                      # Home（側欄殼＋中央對話）取代純卡片首屏
    login/page.tsx                # 入場畫面（邀請碼／帳密）
    projects/page.tsx             # 「全部專案」次要總覽
    projects/[id]/page.tsx        # 工作區：外層 AppShell＋既有雙欄邏輯
    api/auth/login/route.ts       # 驗證憑證、設 session
    api/auth/logout/route.ts      # 清 session
    api/auth/me/route.ts          # 目前使用者
    layout.tsx                    # 主題 class／偏好 bootstrap（若需）
  src/components/
    AppShell.tsx                  # 側欄／rail／user menu／sheet 掛載點
    ProjectRail.tsx               # 專案列表＋hover tip＋快捷 Retry／Delete
    HomeComposer.tsx              # Home 建議＋composer＋建立過渡
    StatusPlain.tsx               # 白話狀態＋下一步
    SuggestChips.tsx              # 依狀態情境 chips
    SettingsSheet.tsx             # Settings／Preferences／Appearance
  src/lib/
    auth.ts                       # 憑證載入、驗證、session cookie、user id
    shell-prefs.ts                # localStorage 偏好／panel／collapse
    status-copy.ts                # 機器狀態 → 白話／下一步
  # 既有：projects.ts、access.ts、visitor.ts（與 auth user id 對齊；auth 開啟時關閉 legacy 無主旁路）
prototypes/relay-ux-v5.html       # UX 對齊參考（不作為行為唯一真相）
```

## Architecture Overview

```text
Browser
  │
  ├─ Unauthenticated
  │     → /login（邀請碼 或 帳號+密碼）
  │
  └─ Authenticated (session cookie)
        ├─ /                 Home：AppShell + starters + composer
        │                      POST create project → /projects/:id
        ├─ /projects         全部專案次要總覽
        └─ /projects/:id     AppShell (預設 rail) + 既有 chat|preview 工作區
                               └─ 既有 APIs（messages/SSE/files/assets/share…）
                                    access：owner = session.userId
                                    share：只讀例外（文件化）
```

## Implementation Phases (design-level)

1. **Auth 基礎**：憑證設定、login／logout／me、middleware 或 layout 閘門、owner 綁定
2. **AppShell**：側欄／rail／tip／New→Home／user menu
3. **Home＋全部專案**：開專案過渡；次要總覽
4. **工作區搬進殼層**：不回歸清單逐項；白話狀態、情境 chips、Share toast
5. **Settings sheet＋主題＋本機偏好**：panel 記憶、清場快捷
6. **Polish／quickstart 驗收**

## Complexity Tracking

無 constitution 違規需追蹤。Auth 為規格新增 P1，屬必要複雜度（非範圍膨脹）。
