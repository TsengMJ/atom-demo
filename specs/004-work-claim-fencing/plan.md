# Implementation Plan: 工作搶佔與圍欄令牌（Work Claim + Fencing）

**Branch**: `004-work-claim-fencing` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-work-claim-fencing/spec.md`（含 Clarifications Session 2026-12-16 全部推薦選項）。

## Summary

在現有 Relay 建置路徑上，以 **Hot-bit 條件式搶佔**＋**Fencing Token（圍欄令牌）** 取代脆弱的 in-memory `confirmLocks`，硬化「確認／接續／重試／取消」競態：同一專案 **實現（implement）** 區段同時最多一個有效持有者；每次搶佔發出單調遞增令牌；終態與對外可見結案提交必須驗令牌，否則拒絕採納。租約過期只解除卡死並開放**手動**重試／接續（不自動重開）。訪客只見白話忙碌／狀態；完整搶佔稽核存系統側。本輪不實作第二區段並行搶佔。

## Technical Context

**Language/Version**: TypeScript 5.x / Node.js 22（沿用 monorepo）

**Primary Dependencies**: Next.js App Router（`apps/web`）；既有 `packages/cursor-runner`（attempt 內 auto-retry 不變）；Zod 可選校驗

**Storage**: 既有 `data/relay.json`＋`withDb` 讀改寫（本輪不引入 Redis／外部分散式鎖；搶佔／令牌驗證必須在單一 `withDb` 閉包內完成）

**Testing**: Vitest 單元（claim CAS、fence 拒絕、租約過期→可重試、雙重 confirm）；既有 mock Cursor 路徑回歸；可選手測／既有 E2E 競態腳本

**Target Platform**: 與 Relay 相同（本機／Mac Mini + Tunnel）

**Project Type**: 既有 Web harness 強化（非新服務）

**Performance Goals**: 搶佔／忙碌回覆與現有 API 同量級（一次操作內明確結果）；令牌驗證為同步 DB 條件更新，不新增遠端往返

**Constraints**: 不改 Cursor CLI 協定；不自研 coding agent；不排隊第二次 confirm；不把技術搶佔事件灌進訪客時間軸；全站／IP run slot 與 work claim 正交保留

**Scale/Scope**: Demo 級單機；每專案實現區段單持有者；租約分鐘級可配置（預設對齊心跳量級，見 research）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

專案 constitution 仍為範本占位。本計劃以 spec 為準，務實閘門：

- [x] 規格驅動：對齊 FR-001–012、US1–5、SC-001–006 與 Clarifications
- [x] 可測試：雙重 confirm、取消後舊成功、租約過期手動重試、fence 拒絕有單元／合約驗證
- [x] 簡單優先：沿用 `relay.json`＋CAS；不引入外鎖服務
- [x] 秘密不進前端／不進 git（本功能無新秘密）
- [x] 權限沿用既有專案寫入閘門（FR-011；tasks 含核對路由）

**Post-design re-check**: 通過（見 research／data-model／contracts）。

## Project Structure

### Documentation (this feature)

```text
specs/004-work-claim-fencing/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── work-claim.md
└── tasks.md
```

### Source Code (touched)

```text
apps/web/src/lib/
  store.ts                 # WorkItem + ClaimEvent 持久化欄位
  work-claim.ts            # NEW: claim / assertFence / invalidate / expireLease
  projects.ts              # confirmRun / resumeImplement / cancelRun / implement 終態接 fence
  rate-limit.ts            # 不變（容量與 claim 正交）；確認路徑仍用 slot
apps/web/src/app/api/projects/[id]/
  confirm/route.ts         # 忙碌 → 409 busy（明確錯誤）
  retry/route.ts           # 租約過期後可重試；busy 語意一致
tests/unit/
  work-claim.test.ts       # NEW: CAS / fence / lease → retryable
```

## Architecture Overview

```text
confirm / resume / retry (authorized)
        │
        ▼
  tryAcquireRunSlot (capacity) ── busy if full
        │
        ▼
  claimWorkItem(project, section=implement)   ← Hot-bit CAS in withDb
        │ ok → fence N, lease_until
        │ fail → 409 busy（不排隊、不靜默重放）
        ▼
  implementWithCursor(..., fence N)
        │  progress steps（fence 有效才寫）
        │  auto-retry attempts（同 fence）
        ▼
  commitTerminal / ready / fail ── assertFence(N) 否則丟棄＋claim_event rejected
        │
cancel / supersede / new claim ── bump fence, invalidate old
lease expired ── project → failed|cancelled|retryable（可配置對齊現況），NOT auto-start
```

### 對齊 Clarifications

| 決策 | 實作落點 |
|------|----------|
| 租約過期須手動重試 | `expireStaleClaims` 只改狀態；不呼叫 `implementWithCursor` |
| 受保護提交深度 B | `assertFence` 包終態、ready、結案文案；步驟進度另路徑 |
| 忙碌不排隊 | claim 失敗 → `code: busy`；移除對 `confirmLocks` 的依賴 |
| 系統側稽核 | `claim_events[]`；訪客時間軸不發技術事件 |
| 僅實現區段 | `section` 固定 `"implement"`；其他值本輪不 claim |

## Complexity Tracking

| 決策 | 為何必要 | 較簡替代為何不足 |
|------|----------|------------------|
| 獨立 WorkItem＋fence | 取消／接續後舊執行可能晚到成功 | 僅 AbortSignal／`isRunCancelled` 有漏檢窗口 |
| 持久化 claim 取代 `confirmLocks` | 重啟／邏輯路徑必須一致 | 記憶體 Set 重啟遺失且與 DB 脫鉤 |
| 租約＋手動重試 | 崩潰卡死必須可恢復且不幽靈開工 | 無租約會永久 running；自動再搶違反澄清 B |

## Phase 0 / Phase 1 Outputs

- [research.md](./research.md) — 儲存 CAS、租約預設、與 cursor-runner 分界
- [data-model.md](./data-model.md) — WorkItem／ClaimEvent／與 Run／Attempt 關係
- [contracts/work-claim.md](./contracts/work-claim.md) — claim／fence／HTTP busy 契約
- [quickstart.md](./quickstart.md) — 驗證場景
