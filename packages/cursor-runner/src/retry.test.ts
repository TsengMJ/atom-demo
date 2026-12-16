import { describe, expect, it } from "vitest";
import { runWithRetry, type RunnerEvent, type StartAttemptInput } from "./index";

describe("runWithRetry", () => {
  it("retries on network then succeeds", async () => {
    const events: RunnerEvent[] = [];
    let calls = 0;
    const result = await runWithRetry(
      {
        runId: "r1",
        projectId: "p1",
        workspacePath: "/tmp",
        prompt: "x",
        heartbeatTimeoutMs: 1000,
        hardTimeoutMs: 5000,
      },
      (e) => events.push(e),
      {
        maxAttempts: 3,
        backoffMs: [1, 1, 1],
        executeAttempt: async (input: StartAttemptInput) => {
          calls += 1;
          if (input.attemptNo === 1) {
            return { ok: false, errorClass: "network", message: "ECONNRESET", retryable: true };
          }
          return { ok: true };
        },
      }
    );
    expect(result.ok).toBe(true);
    expect(calls).toBe(2);
    expect(events.some((e) => e.type === "attempt_failed")).toBe(true);
    expect(events.some((e) => e.type === "attempt_succeeded")).toBe(true);
  });

  it("stops when attempts exhausted", async () => {
    const result = await runWithRetry(
      {
        runId: "r2",
        projectId: "p1",
        workspacePath: "/tmp",
        prompt: "x",
        heartbeatTimeoutMs: 1000,
        hardTimeoutMs: 5000,
      },
      () => undefined,
      {
        maxAttempts: 2,
        backoffMs: [1],
        executeAttempt: async () => ({
          ok: false,
          errorClass: "heartbeat",
          message: "hung",
          retryable: true,
        }),
      }
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.attempts).toBe(2);
  });
});
