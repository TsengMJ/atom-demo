import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withDb } from "./store";
import {
  assertFence,
  claimImplement,
  expireStaleClaims,
  invalidateClaim,
} from "./work-claim";

function freshDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "relay-claim-"));
  process.env.RELAY_DATA_DIR = dir;
  process.env.RELAY_WORK_LEASE_MS = "5000";
  return dir;
}

describe("work-claim", () => {
  let dir: string;

  beforeEach(() => {
    dir = freshDataDir();
  });

  afterEach(() => {
    delete process.env.RELAY_DATA_DIR;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it("double claim: one ok one busy", () => {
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
    const a = claimImplement("p1", "runA", "run:runA");
    const b = claimImplement("p1", "runB", "run:runB");
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.code).toBe("busy");
    const events = withDb((db) => db.claim_events.map((e) => e.type));
    expect(events).toContain("claimed");
    expect(events).toContain("busy_rejected");
  });

  it("invalidate then assertFence rejects", () => {
    withDb((db) => {
      db.projects.push({
        id: "p2",
        title: "t",
        idea: "i",
        status: "running",
        share_token: "s",
        workspace_path: dir,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });
    const a = claimImplement("p2", "run1", "run:run1");
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    invalidateClaim("p2", "cancel");
    expect(assertFence(a.workItemId, a.fence)).toBe(false);
    const types = withDb((db) => db.claim_events.map((e) => e.type));
    expect(types).toContain("invalidated");
    expect(types).toContain("fence_rejected");
  });

  it("expireStaleClaims marks expired without auto claim", () => {
    process.env.RELAY_WORK_LEASE_MS = "1";
    withDb((db) => {
      db.projects.push({
        id: "p3",
        title: "t",
        idea: "i",
        status: "running",
        share_token: "s",
        workspace_path: dir,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      db.runs.push({
        id: "runX",
        project_id: "p3",
        trigger: "initial",
        status: "running",
        idempotency_key: "k",
        current_stage: "implement",
        created_at: new Date().toISOString(),
      });
    });
    const a = claimImplement("p3", "runX", "run:runX");
    expect(a.ok).toBe(true);
    // Wait past 1ms lease
    const past = new Date(Date.now() + 50);
    const { expired } = expireStaleClaims(past);
    expect(expired).toBeGreaterThanOrEqual(1);
    const db = withDb((d) => d);
    const item = db.work_items.find((w) => w.project_id === "p3");
    expect(item?.status).toBe("expired");
    expect(db.projects.find((p) => p.id === "p3")?.status).toBe("failed");
    // No new claimed item auto-created
    expect(db.work_items.filter((w) => w.status === "claimed")).toHaveLength(0);
  });

  it("assertFence rejects after lease expiry without expire scan", () => {
    process.env.RELAY_WORK_LEASE_MS = "1";
    withDb((db) => {
      db.projects.push({
        id: "p5",
        title: "t",
        idea: "i",
        status: "running",
        share_token: "s",
        workspace_path: dir,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });
    const a = claimImplement("p5", "run1", "run:run1");
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    // Lease 1ms — wait then assert without calling expireStaleClaims
    const start = Date.now();
    while (Date.now() - start < 5) {
      /* spin */
    }
    expect(assertFence(a.workItemId, a.fence)).toBe(false);
  });

  it("after expire, new claim gets higher fence", () => {
    process.env.RELAY_WORK_LEASE_MS = "1";
    withDb((db) => {
      db.projects.push({
        id: "p4",
        title: "t",
        idea: "i",
        status: "running",
        share_token: "s",
        workspace_path: dir,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });
    const a = claimImplement("p4", "run1", "run:run1");
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expireStaleClaims(new Date(Date.now() + 50));
    process.env.RELAY_WORK_LEASE_MS = "60000";
    const b = claimImplement("p4", "run2", "run:run2");
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(b.fence).toBeGreaterThan(a.fence);
    expect(assertFence(a.workItemId, a.fence)).toBe(false);
  });
});
