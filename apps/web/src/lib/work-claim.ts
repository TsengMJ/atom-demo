import { ulid } from "ulid";
import { config } from "./config";
import { withDb, type ClaimEvent, type DbFile, type WorkItem } from "./store";

export const IMPLEMENT_SECTION = "implement";

function nowIso(d = new Date()) {
  return d.toISOString();
}

function leaseUntilIso(from = Date.now()) {
  return new Date(from + config.workLeaseMs).toISOString();
}

export function ensureWorkCollections(db: DbFile) {
  if (!db.work_items) db.work_items = [];
  if (!db.claim_events) db.claim_events = [];
}

function appendEvent(
  db: DbFile,
  input: Omit<ClaimEvent, "id" | "created_at"> & { created_at?: string }
) {
  ensureWorkCollections(db);
  db.claim_events.push({
    id: ulid(),
    created_at: input.created_at || nowIso(),
    project_id: input.project_id,
    work_item_id: input.work_item_id,
    run_id: input.run_id,
    type: input.type,
    fence: input.fence,
    detail: input.detail,
  });
}

function activeClaimed(
  db: DbFile,
  projectId: string,
  section: string,
  at: Date
): WorkItem | undefined {
  ensureWorkCollections(db);
  return db.work_items.find(
    (w) =>
      w.project_id === projectId &&
      w.section === section &&
      w.status === "claimed" &&
      !!w.lease_until &&
      Date.parse(w.lease_until) > at.getTime()
  );
}

function latestFence(db: DbFile, projectId: string, section: string): number {
  ensureWorkCollections(db);
  let max = 0;
  for (const w of db.work_items) {
    if (w.project_id === projectId && w.section === section && w.fence > max) max = w.fence;
  }
  return max;
}

function markExpiredItem(db: DbFile, item: WorkItem, at: Date) {
  item.status = "expired";
  item.updated_at = nowIso(at);
  appendEvent(db, {
    project_id: item.project_id,
    work_item_id: item.id,
    run_id: item.run_id,
    type: "lease_expired",
    fence: item.fence,
    detail: "lease_expired",
  });
  const run = db.runs.find((r) => r.id === item.run_id);
  if (run && ["running", "queued"].includes(run.status)) {
    run.status = "failed";
    run.error_summary = "lease_expired";
    run.finished_at = nowIso(at);
  }
  const p = db.projects.find((x) => x.id === item.project_id);
  if (p && p.status === "running") {
    p.status = "failed";
    p.updated_at = nowIso(at);
  }
}

/** Expire overdue claimed items inside an open db transaction. */
export function expireStaleClaimsOn(db: DbFile, at = new Date()): number {
  ensureWorkCollections(db);
  let expired = 0;
  for (const w of db.work_items) {
    if (w.status !== "claimed" || !w.lease_until) continue;
    if (Date.parse(w.lease_until) > at.getTime()) continue;
    markExpiredItem(db, w, at);
    expired += 1;
  }
  return expired;
}

/** Scan claimed leases past due → expired + project retryable. Never auto-starts implement. */
export function expireStaleClaims(at = new Date()): { expired: number } {
  return withDb((db) => ({ expired: expireStaleClaimsOn(db, at) }));
}

export type ClaimOk = { ok: true; workItemId: string; fence: number };
export type ClaimBusy = { ok: false; code: "busy" };

/** Claim implement inside an open db transaction. */
export function claimImplementOn(
  db: DbFile,
  projectId: string,
  runId: string,
  owner: string,
  at = new Date()
): ClaimOk | ClaimBusy {
  ensureWorkCollections(db);
  for (const w of db.work_items) {
    if (
      w.project_id === projectId &&
      w.section === IMPLEMENT_SECTION &&
      w.status === "claimed" &&
      w.lease_until &&
      Date.parse(w.lease_until) <= at.getTime()
    ) {
      markExpiredItem(db, w, at);
    }
  }

  const active = activeClaimed(db, projectId, IMPLEMENT_SECTION, at);
  if (active) {
    appendEvent(db, {
      project_id: projectId,
      work_item_id: active.id,
      run_id: runId,
      type: "busy_rejected",
      fence: active.fence,
      detail: "implement_already_claimed",
    });
    return { ok: false, code: "busy" };
  }

  const fence = latestFence(db, projectId, IMPLEMENT_SECTION) + 1;
  const id = ulid();
  const ts = nowIso(at);
  db.work_items.push({
    id,
    project_id: projectId,
    run_id: runId,
    section: IMPLEMENT_SECTION,
    status: "claimed",
    claim_owner: owner,
    fence,
    lease_until: leaseUntilIso(at.getTime()),
    attempt_no: 1,
    created_at: ts,
    updated_at: ts,
  });
  appendEvent(db, {
    project_id: projectId,
    work_item_id: id,
    run_id: runId,
    type: "claimed",
    fence,
    detail: owner,
  });
  return { ok: true, workItemId: id, fence };
}

export function claimImplement(projectId: string, runId: string, owner: string): ClaimOk | ClaimBusy {
  return withDb((db) => claimImplementOn(db, projectId, runId, owner));
}

export function assertFenceOn(db: DbFile, workItemId: string, fence: number, at = new Date()): boolean {
  ensureWorkCollections(db);
  const item = db.work_items.find((w) => w.id === workItemId);
  if (!item) {
    appendEvent(db, {
      project_id: "unknown",
      work_item_id: workItemId,
      run_id: null,
      type: "fence_rejected",
      fence,
      detail: "missing_work_item",
    });
    return false;
  }
  const leaseOk = !!item.lease_until && Date.parse(item.lease_until) > at.getTime();
  const ok = item.status === "claimed" && item.fence === fence && leaseOk;
  if (!ok) {
    appendEvent(db, {
      project_id: item.project_id,
      work_item_id: item.id,
      run_id: item.run_id,
      type: "fence_rejected",
      fence,
      detail: `expected=${item.fence} status=${item.status} leaseOk=${leaseOk}`,
    });
  }
  return ok;
}

export function assertFence(workItemId: string, fence: number): boolean {
  return withDb((db) => assertFenceOn(db, workItemId, fence));
}

export function invalidateClaimOn(db: DbFile, projectId: string, reason: string): void {
  ensureWorkCollections(db);
  for (const w of db.work_items) {
    if (w.project_id !== projectId || w.section !== IMPLEMENT_SECTION) continue;
    if (w.status !== "claimed") continue;
    w.status = "cancelled";
    w.updated_at = nowIso();
    appendEvent(db, {
      project_id: projectId,
      work_item_id: w.id,
      run_id: w.run_id,
      type: "invalidated",
      fence: w.fence,
      detail: reason,
    });
  }
}

export function invalidateClaim(projectId: string, reason: string): void {
  withDb((db) => invalidateClaimOn(db, projectId, reason));
}

export function renewLease(workItemId: string, fence: number, attemptNo?: number): boolean {
  return withDb((db) => {
    ensureWorkCollections(db);
    const item = db.work_items.find((w) => w.id === workItemId);
    if (!item || item.status !== "claimed" || item.fence !== fence) return false;
    const at = new Date();
    if (!item.lease_until || Date.parse(item.lease_until) <= at.getTime()) return false;
    item.lease_until = leaseUntilIso(at.getTime());
    item.updated_at = nowIso(at);
    if (typeof attemptNo === "number" && attemptNo > 0) item.attempt_no = attemptNo;
    return true;
  });
}

export function completeClaimOn(
  db: DbFile,
  workItemId: string,
  fence: number,
  status: "done" | "failed" | "cancelled"
): boolean {
  ensureWorkCollections(db);
  const item = db.work_items.find((w) => w.id === workItemId);
  const at = new Date();
  const leaseOk = !!item?.lease_until && Date.parse(item.lease_until) > at.getTime();
  if (!item || item.status !== "claimed" || item.fence !== fence || !leaseOk) {
    if (item) {
      appendEvent(db, {
        project_id: item.project_id,
        work_item_id: item.id,
        run_id: item.run_id,
        type: "fence_rejected",
        fence,
        detail: `complete_${status}_rejected`,
      });
    }
    return false;
  }
  item.status = status;
  item.updated_at = nowIso();
  appendEvent(db, {
    project_id: item.project_id,
    work_item_id: item.id,
    run_id: item.run_id,
    type: "released",
    fence,
    detail: status,
  });
  return true;
}

export function completeClaim(
  workItemId: string,
  fence: number,
  status: "done" | "failed" | "cancelled"
): boolean {
  return withDb((db) => completeClaimOn(db, workItemId, fence, status));
}

export function fenceStillValid(workItemId: string, fence: number): boolean {
  return withDb((db) => {
    ensureWorkCollections(db);
    const item = db.work_items.find((w) => w.id === workItemId);
    if (!item || item.status !== "claimed" || item.fence !== fence) return false;
    return !!item.lease_until && Date.parse(item.lease_until) > Date.now();
  });
}

/** Like fenceStillValid but records fence_rejected when invalid (for audit on discard). */
export function assertFenceOrReject(workItemId: string, fence: number): boolean {
  return withDb((db) => assertFenceOn(db, workItemId, fence));
}

export function hasActiveImplementClaimOn(db: DbFile, projectId: string, at = new Date()): boolean {
  return !!activeClaimed(db, projectId, IMPLEMENT_SECTION, at);
}

/** Record busy_rejected against the active claim (if any). */
export function rejectBusyOn(db: DbFile, projectId: string, runId: string | null = null): void {
  const active = activeClaimed(db, projectId, IMPLEMENT_SECTION, new Date());
  appendEvent(db, {
    project_id: projectId,
    work_item_id: active?.id ?? null,
    run_id: runId,
    type: "busy_rejected",
    fence: active?.fence ?? null,
    detail: "implement_already_claimed",
  });
}
