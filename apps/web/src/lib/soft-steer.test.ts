import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withDb } from "./store";
import {
  beginCursorTurn,
  discardSteerForRun,
  endCursorTurn,
  enqueueSteer,
  hasActiveCursorTurn,
  listPendingSteer,
  resetActiveCursorTurnsForTests,
} from "./soft-steer";

function freshDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "relay-steer-"));
  process.env.RELAY_DATA_DIR = dir;
  return dir;
}

describe("soft-steer", () => {
  let dir: string;

  beforeEach(() => {
    dir = freshDataDir();
    resetActiveCursorTurnsForTests();
  });

  afterEach(() => {
    resetActiveCursorTurnsForTests();
    delete process.env.RELAY_DATA_DIR;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it("begin/end single-flight with token", () => {
    expect(hasActiveCursorTurn("p1")).toBe(false);
    const t1 = beginCursorTurn("p1", "implement", { runId: "r1" });
    expect(t1).toBeTruthy();
    expect(hasActiveCursorTurn("p1")).toBe(true);
    expect(beginCursorTurn("p1", "clarify")).toBeNull();
    expect(endCursorTurn("p1", "wrong-token")).toBeNull();
    expect(hasActiveCursorTurn("p1")).toBe(true);
    expect(endCursorTurn("p1", t1)).toBeTruthy();
    expect(hasActiveCursorTurn("p1")).toBe(false);
  });

  it("enqueue pending then discard by run", () => {
    withDb((db) => {
      db.projects.push({
        id: "p1",
        title: "t",
        idea: "i",
        status: "running",
        share_token: "s",
        workspace_path: dir,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });
    beginCursorTurn("p1", "implement", { runId: "runA" });
    enqueueSteer({
      projectId: "p1",
      messageId: "m1",
      text: "改成藍色",
      boundRunId: "runA",
      boundTurnKind: "implement",
    });
    enqueueSteer({
      projectId: "p1",
      messageId: "m2",
      text: "再加標題",
      boundRunId: "runA",
      boundTurnKind: "implement",
    });
    expect(listPendingSteer("p1")).toHaveLength(2);
    discardSteerForRun("p1", "runA");
    expect(listPendingSteer("p1")).toHaveLength(0);
  });
});

describe("soft-steer postMessage", () => {
  let dir: string;

  beforeEach(() => {
    dir = freshDataDir();
    resetActiveCursorTurnsForTests();
    process.env.RELAY_MOCK_CURSOR = "1";
  });

  afterEach(() => {
    resetActiveCursorTurnsForTests();
    delete process.env.RELAY_DATA_DIR;
    delete process.env.RELAY_MOCK_CURSOR;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it("active implement turn → steered not busy", async () => {
    const { postMessage } = await import("./projects");
    withDb((db) => {
      db.projects.push({
        id: "p-steer",
        title: "t",
        idea: "電商頁",
        status: "running",
        share_token: "s",
        workspace_path: dir,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      db.runs.push({
        id: "run1",
        project_id: "p-steer",
        trigger: "initial",
        status: "running",
        idempotency_key: "k1",
        current_stage: "implement",
        created_at: new Date().toISOString(),
      });
    });
    beginCursorTurn("p-steer", "implement", { runId: "run1" });
    const result = postMessage("p-steer", "請把主色改成藍色");
    expect(result).toMatchObject({ steered: true, queued: true });
    expect(listPendingSteer("p-steer")).toHaveLength(1);
  });

  it("confirm phrase while running → busy not steered", async () => {
    const { postMessage } = await import("./projects");
    withDb((db) => {
      db.projects.push({
        id: "p-busy",
        title: "t",
        idea: "電商頁",
        status: "running",
        share_token: "s",
        workspace_path: dir,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });
    beginCursorTurn("p-busy", "implement", { runId: "run1" });
    expect(() => postMessage("p-busy", "確認開始建置")).toThrow(/進行/);
    try {
      postMessage("p-busy", "確認開始建置");
    } catch (e) {
      expect((e as Error & { code?: string }).code).toBe("busy");
    }
    expect(listPendingSteer("p-busy")).toHaveLength(0);
  });

  it("idempotency key replays steer enqueue", async () => {
    const { postMessage } = await import("./projects");
    withDb((db) => {
      db.projects.push({
        id: "p-idem",
        title: "t",
        idea: "電商頁",
        status: "running",
        share_token: "s",
        workspace_path: dir,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });
    beginCursorTurn("p-idem", "implement", { runId: "run1" });
    const a = postMessage("p-idem", "請改藍色主題配色", "idem-1");
    const b = postMessage("p-idem", "請改藍色主題配色", "idem-1");
    expect(a).toMatchObject({ steered: true });
    expect(b).toMatchObject({ steered: true, replay: true, messageId: a.messageId });
    expect(listPendingSteer("p-idem")).toHaveLength(1);
  });

  it("blocks reading .relay via readFileSafe", async () => {
    const { readFileSafe } = await import("./projects");
    fs.mkdirSync(path.join(dir, ".relay"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".relay", "context.md"), "secret", "utf8");
    withDb((db) => {
      db.projects.push({
        id: "p-relay",
        title: "t",
        idea: "i",
        status: "ready",
        share_token: "s",
        workspace_path: dir,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });
    expect(() => readFileSafe("p-relay", ".relay/context.md")).toThrow(/Forbidden/);
  });
});
