# Research: Relay / Atoms Demo Harness

## 1. Cursor 非互動執行

**Decision**: 使用 Cursor Agent CLI headless：`agent -p --force`（必要時 `--output-format stream-json`），工作目錄設為該專案 `workspaces/{projectId}`，以 `CURSOR_API_KEY` 認證。

**Rationale**: 符合「不自研 agent、Mac Mini 自動呼叫、評審無需本機 Cursor」；官方支援 print mode 改檔。

**Alternatives considered**:
- Cloud Agents REST `POST /v1/agents`：適合雲端，但本約束是 Mac Mini 本機產物與預覽，本機 CLI 更直觀。
- 僅 IDE 內人工點：違反 FR-004 遠端自助。

## 2. Cursor 失敗主動偵測與重試

**Decision**: `cursor-runner` 對每次 Attempt：spawn 子行程、解析 stream／stdout 作為心跳、監控 workspace 檔案 mtime 作為次要心跳、wall-clock 與 `heartbeatTimeoutMs` 雙逾時；retryable 錯誤自動指數退避重試（預設 max 3）；Attempt 與事件持久化。

**Rationale**: 網路抖動常見；僅靠手動重試無法滿足「主動發現並重試」；心跳避免無限轉圈（對齊 SC-002／FR-009a）。

**Alternatives considered**:
- 只看 exit code：無法發現掛起。
- 無限重試：可能燒額度／鎖死佇列。
- 依賴 Cursor 內建重試：不可控、對 UI 不透明。

## 3. Hugging Face 產圖

**Decision**: 使用 Hugging Face Inference API（text-to-image）於 `packages/asset-gen`；**預設模型** `black-forest-labs/FLUX.1-schnell`，以 `HF_IMAGE_MODEL` 覆蓋；對 Cursor 暴露 CLI／HTTP 工具；產物寫入 `workspaces/{id}/assets/` 並登記 DB。

**Rationale**: 使用者指定 Hugging Face；Cursor 文本強、產圖弱，需外掛工具；schnell 類模型適合筆試時程的快速迭代。

**Alternatives considered**:
- SDXL 作預設：可行但本輪選定 FLUX schnell。
- DALL·E／其他商用 API：非使用者指定。
- 純占位 SVG：可作 fallback，但不能取代真實產圖演示。

## 4. 應用與持久化棧

**Decision**: Next.js App Router 單體 + SQLite + 本機 workspace 目錄；預覽用獨立靜態／小伺服埠或同源 `/preview/{projectId}` 反代。

**Rationale**: 單機 Mac Mini 部署簡單；SQLite 零運維；符合筆試時程。

**Alternatives considered**: Postgres／Docker Compose：過重。純前端 localStorage：無法跨評審裝置與 Cursor 工作區一致。

## 5. 即時進度

**Decision**: SSE（Server-Sent Events）推送 Run 事件（階段、動作卡、重試、完成／失敗）。

**Rationale**: 單向進度足夠；比 WebSocket 簡單。

**Alternatives considered**: 輪詢：延遲與負載較差。WebSocket：雙向非必需。

## 6. 部署

**Decision**: 本機 `next start`（或 PM2）+ `cloudflared tunnel` 綁自有 domain。

**Rationale**: 使用者已有 domain 與 Tunnel 意願；免開埠。

**Alternatives considered**: 僅 trycloudflare 臨時域：可作備援，非正式交付首選。

## 7. UX／產品邊界（已由 spec 鎖定）

**Decision**: 無邀請碼、無 Publish、無 stage rail、Mike／Alex 人設、灰白極簡、Code Save 自動刷新 Preview、Assets 本輪不強制上傳／播放。

**Rationale**: 澄清 Session 2026-12-16。

## 8. 新建專案啟動方式

**Decision**: 建立空專案 → 進入工作區 → **首則訊息**觸發首輪 Run。

**Rationale**: 對齊「第一則訊息＝構想」UX；避免建立 API 與聊天雙路徑搶跑。

**Alternatives considered**:
- `POST /projects` 帶 idea 立即 enqueue：已否決。
- 兩種都支援：增加分支複雜度，本輪不做。
