# Contract: Cursor Runner

## Interface（TypeScript 概念）

```ts
type StartAttemptInput = {
  runId: string;
  projectId: string;
  workspacePath: string;
  prompt: string;
  attemptNo: number;
  heartbeatTimeoutMs: number; // default 90000
  hardTimeoutMs: number;      // default 900000
};

type RunnerEvent =
  | { type: "attempt_started"; attemptNo: number }
  | { type: "heartbeat"; at: string; source: "stdout" | "stream" | "fs" }
  | { type: "log"; line: string }
  | { type: "attempt_succeeded"; attemptNo: number }
  | { type: "attempt_failed"; attemptNo: number; errorClass: ErrorClass; retryable: boolean; message: string };

type ErrorClass = "network" | "timeout" | "heartbeat" | "crash" | "unknown";

type RunWithRetryResult =
  | { ok: true; attempts: number }
  | { ok: false; attempts: number; errorClass: ErrorClass; message: string };
```

## CLI invocation（預設）

```bash
cd "$WORKSPACE"
# Prefer project-bound chat: create once via `agent create-chat`, then resume
agent -p --force --trust --resume "$CHAT_ID" --output-format stream-json "$PROMPT"
```

環境：本機已登入的 `agent` CLI 即可（可選 `CURSOR_API_KEY`）。

### Project ↔ Cursor session

| 行為 | 要求 |
|------|------|
| 每專案一個 `cursor_chat_id` | 持久化於 Relay store |
| 重試／接續 | 優先 `--resume <cursor_chat_id>` |
| Resume 失敗 | `agent create-chat` 開新 session 寫回專案；prompt 指引讀 `.relay/chat-history.md` 與 workspace 路徑 |
| 產物 | 每次呼叫前寫入 `.relay/chat-history.md`、`.relay/context.md` |
| 進行中跟進（soft-steer） | 訪客訊息入隊；當前 CLI 回合結束後以同一 `cursor_chat_id` `--resume` 合併接續（見 `specs/005-soft-steer-chat/`） |

## Retry policy

| 參數 | 預設 |
|------|------|
| maxAttempts | 3 |
| backoff | 2s, 5s, 15s（可配置） |
| heartbeatTimeoutMs | 90000 |
| hardTimeoutMs | 900000 |

`retryable=true` 當：`network`｜`timeout`｜`heartbeat`｜可辨識暫態 crash。  
非 retryable：明確權限／配額耗盡等（若可解析）→ 直接 `failed_final`。

## 主動偵測義務

Runner MUST：

1. 在心跳超時時 **kill** 子行程並發 `attempt_failed`（`errorClass=heartbeat`, `retryable=true`）
2. 在硬逾時同樣 kill 並標 `timeout`
3. 將每次自動重試以 `attempt` 事件暴露給 harness／SSE（訪客可見）
4. 同一 `runId` 不得並行兩個 Attempt

## Asset tool（給 Cursor）

Prompt／規則 MUST 指示：需要圖像資產時呼叫：

```bash
npx relay-asset-gen --project "$PROJECT_ID" --prompt "..." --filename "icon.png"
```

或 HTTP `POST /api/projects/:id/assets/generate`（僅 loopback）。失敗時 Cursor 可重試一次或降級為占位並在報告中註明。

預設 HF 模型：`black-forest-labs/FLUX.1-schnell`（環境變數 `HF_IMAGE_MODEL` 可覆蓋）。

## Implement 交付順序

同一 Cursor session 內 MUST：

1. **先調研呈現**：針對構想類別研究 2–4 個業界主流／相似產品的呈現方式；寫入 `.relay/presentation-research.md`（參考來源、版面／視覺模式、**桌面 Web 與手機 H5 差異**、將採用的具體決策）。禁止未調研就直接丟出空白表單／通用卡片牆。
2. **再**寫入根目錄 `preview.html`（自包含互動 HTML 原型，落實上述決策，並使用 `assets/` 媒體）— Relay Preview 在尚無 `frontend/dist` 時展示此檔；首屏須有可信的產品感（層級、影像／影片、克制動效），不得過於簡易。
3. **再**完成 `frontend/`（Vite + React，延續同一呈現品質）與 `backend/`；`frontend/dist` 就緒後 Preview 優先改吃 dist
4. **響應式 Web + H5（必做）**：Relay Preview 可切換全寬桌面與約 390px 手機框。兩端皆須可用——`viewport` meta、流體寬度／斷點、小屏直向堆疊；禁止橫向捲動、按鈕／文字被裁切、僅桌面固定寬導致溢出；圖片可縮放；核心操作不得只靠 hover。

`preview.html` 為 interim，不是最終產品；呈現調研是為了抬高 interim 與最終 UI 的下限。
