# Quickstart: Soft Steer Chat

## Prerequisites

- Relay 本機可跑（與既有 001／003 quickstart 相同）
- Mock Cursor（`RELAY_MOCK_CURSOR=1`）足夠驗證佇列／單飛／HTTP；真實 `--resume` 接續可另用手測

## Setup

```bash
# 依專案慣例啟動 web（例）
cd apps/web && pnpm dev
# 或 scripts/start-relay.sh
```

登入後從 Home 建專案。

## Validation scenarios

### 1. 建置中跟進不被 busy 拒（SC-001／SC-002）

1. 構想 → 對齊 → 確認開始建置，進入 `running`。
2. 立刻 `POST /api/projects/:id/messages` 送「請把主色改成藍色」。
3. **期望**：200，`steered: true`；時間軸有該 user 訊息；專案仍 running（未 cancel）。
4. 等當前建置回合結束（mock 可加速）。
5. **期望**：出現接續處理／白話「已依補充繼續」類回應；非 409。

### 2. 對齊中連打兩則不互搶（SC-003）

1. 送構想進入對齊進行中（clarify agent／進度泡泡 live）。
2. 快速連送兩則補充。
3. **期望**：兩則皆在時間軸；不會同時出現兩條完整、互覆蓋的對齊終態；結束後補充被納入。

### 3. 雙重確認仍 busy（SC-004／FR-007）

1. `awaiting_confirm` 時並行兩次 confirm（或確認短語）。
2. **期望**：僅一次開工；另一次 409 `busy`（與 004 一致）。

### 4. Cancel 不清出幽靈建置（SC-005）

1. 建置中送跟進（queued）。
2. Cancel。
3. **期望**：離開進行中；該批跟進不把專案標成 ready；時間軸使用者訊息仍可見。

### 5. Idle 主路徑回歸（SC-004）

構想 → 對齊 → 確認 → 建置 → Preview 仍可手動跑通。

## Contract refs

- [contracts/soft-steer.md](./contracts/soft-steer.md)
- [data-model.md](./data-model.md)
- 004：[../004-work-claim-fencing/contracts/work-claim.md](../004-work-claim-fencing/contracts/work-claim.md)（confirm busy 不變）
