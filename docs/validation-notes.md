# Validation notes（quickstart V1–V6）

Date: 2026-12-16  
Mode: `RELAY_MOCK_CURSOR=1` `RELAY_MOCK_HF=1` `RELAY_MOCK_FAIL_FIRST=1`

| Check | Result | Notes |
|-------|--------|-------|
| V1 構想→Confirm→Preview | PASS (API + UI) | Create → message → confirm → status `ready`；messages 含自動重試文案 |
| V2 預覽資料持久化 | PASS | `PUT/GET preview-data`；重整後 todos 仍在 |
| V3 Code Save → Preview refresh | PASS | `PUT files` 回傳 `previewRev`；UI 切回 Preview |
| V4 Assets 篩選／HF | PASS (mock) | 建置後有 `icon.png`；`source=system` under mock |
| V5 Projects 儀表板 | PASS | `/` 列表＋ New project 進工作區 |
| V6 Share／Tunnel | PARTIAL | Share token API＋UI 複製連結；Tunnel 文件見 `docs/deploy-tunnel.md`（未在本機實際建 tunnel） |

Unit: `pnpm --filter @relay/cursor-runner test` — retry／network／exhausted 路徑通過。
