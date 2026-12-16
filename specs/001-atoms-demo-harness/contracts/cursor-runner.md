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
agent -p --force --trust --output-format stream-json "$PROMPT"
```

環境：`CURSOR_API_KEY` 必填（僅伺服器）。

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
