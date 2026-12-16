# Quickstart / Validation: 工作搶佔與圍欄令牌

**Feature**: 004-work-claim-fencing | **Date**: 2026-12-16

## Prerequisites

- Relay 可於本機啟動（mock Cursor／HF 即可：`RELAY_MOCK_CURSOR=1 RELAY_MOCK_HF=1`）。
- 單元測試：`pnpm`／repo 既有 vitest 指令。
- 參考契約：[contracts/work-claim.md](./contracts/work-claim.md)、[data-model.md](./data-model.md)。

## Automated checks

```bash
pnpm --filter @relay/web test
```

預期覆蓋：
1. 雙重 claim → 一成一 busy
2. invalidate／cancel 後舊 fence 終態提交被拒
3. 租約過期 → 可重試；expire 本身不自動开工
4. 過期後 retry claim 取得更高 fence；舊 fence 拒絕

## Manual / API scenarios

1. **雙重 confirm（SC-001／SC-003）**  
   專案 `awaiting_confirm` → 並行兩次 `POST .../confirm` → 一次 200、一次 409 `busy`；最終單一終態。

2. **取消後舊成功（SC-002）**  
   confirm → 快速 cancel → 模擬舊執行提交成功 → Project 不得變 `ready`；系統側有 `fence_rejected` 或等價事件。

3. **租約過期手動重試（SC-004）**  
   將 lease 縮短或快轉時間 → 專案離開卡死 running → `POST .../retry` 一次可開工；過程中無自動第二輪 implement。

4. **主路徑不回歸（SC-005）**  
   構想 → 確認 → mock 建置 → ready；時間軸仍可見自動重試文案（若注入首次失敗）。

5. **稽核（SC-006）**  
   打開 `data/relay.json`（或除錯檢視）可見 `claim_events`；訪客 UI 無令牌事件流。

## Done when

- 上列自動化＋手動場景通過。
- `confirmLocks` 不再是唯一互斥手段（已由 durable claim 取代或等價）。
