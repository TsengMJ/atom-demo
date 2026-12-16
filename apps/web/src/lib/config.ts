import path from "node:path";
import { existsSync } from "node:fs";

function num(name: string, fallback: number) {
  const v = process.env[name];
  if (!v) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function findRoot() {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    dir = path.dirname(dir);
  }
  return path.resolve(process.cwd(), "../..");
}

export const config = {
  /** Optional — logged-in `agent` CLI is enough; key not required. */
  cursorApiKey: process.env.CURSOR_API_KEY || "",
  /**
   * Media: free web stock fetch + code/SVG fallback.
   * Higgsfield / Hugging Face image APIs are not used on the product path.
   */
  assetProvider: "web" as const,
  /** Only when explicitly mocked — real path uses local logged-in `agent` CLI. */
  mockCursor: process.env.RELAY_MOCK_CURSOR === "1",
  /**
   * Optional: spawn Cursor just to classify first-message intent.
   * Default off — semantic classify is instant; Mike clarify is the real agent turn.
   */
  intentAgent: process.env.RELAY_INTENT_AGENT === "1",
  /** When 1, skip network media downloads and write SVG placeholders only. */
  mockMedia: process.env.RELAY_MOCK_MEDIA === "1" || process.env.RELAY_MOCK_HF === "1",
  heartbeatTimeoutMs: num("HEARTBEAT_TIMEOUT_MS", 90_000),
  hardTimeoutMs: num("HARD_TIMEOUT_MS", 900_000),
  maxAttempts: num("CURSOR_MAX_ATTEMPTS", 3),
  /**
   * Work-item lease TTL (implement claim). Default max(heartbeat*2, 3min).
   * Override with RELAY_WORK_LEASE_MS.
   */
  get workLeaseMs() {
    const override = process.env.RELAY_WORK_LEASE_MS;
    if (override) {
      const n = Number(override);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return Math.max(this.heartbeatTimeoutMs * 2, 180_000);
  },
  /** Force first mock attempt to fail with network (for E2E retry demo) */
  mockFailFirst: process.env.RELAY_MOCK_FAIL_FIRST === "1",
  root: findRoot(),
  get dataDir() {
    if (process.env.RELAY_DATA_DIR) return path.resolve(process.env.RELAY_DATA_DIR);
    return path.join(this.root, "data");
  },
  get workspacesRoot() {
    return path.join(this.root, "workspaces");
  },
  dbPath() {
    return path.join(this.dataDir, "relay.db");
  },
  readinessPath() {
    return path.join(this.dataDir, "asset-pipeline-readiness.json");
  },
};
