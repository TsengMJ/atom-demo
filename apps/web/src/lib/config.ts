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
  hfToken: process.env.HF_TOKEN || "",
  hfImageModel: process.env.HF_IMAGE_MODEL || "black-forest-labs/FLUX.1-schnell",
  /** Formal narrative default: higgsfield. huggingface is labeled fallback only. */
  assetProvider: (process.env.RELAY_ASSET_PROVIDER || "higgsfield").toLowerCase() as
    | "higgsfield"
    | "huggingface",
  /**
   * Cheap Higgsfield defaults (~0.12 credits / image).
   * Prefer Soul 2.0 @ 1.5k; one hero only — never video / batch.
   */
  higgsfieldModel: process.env.RELAY_HF_MODEL || "text2image_soul_v2",
  higgsfieldQuality: process.env.RELAY_HF_QUALITY || "1.5k",
  higgsfieldAspect: process.env.RELAY_HF_ASPECT || "16:9",
  /** Only when explicitly mocked — real path uses local logged-in `agent` CLI. */
  mockCursor: process.env.RELAY_MOCK_CURSOR === "1",
  /**
   * Optional: spawn Cursor just to classify first-message intent.
   * Default off — semantic classify is instant; Mike clarify is the real agent turn.
   * Set RELAY_INTENT_AGENT=1 only when you explicitly want a Cursor round-trip for intent.json.
   */
  intentAgent: process.env.RELAY_INTENT_AGENT === "1",
  /** Explicit mock only. HF fallback still needs HF_TOKEN inside asset-gen. */
  mockHf: process.env.RELAY_MOCK_HF === "1",
  heartbeatTimeoutMs: num("HEARTBEAT_TIMEOUT_MS", 90_000),
  hardTimeoutMs: num("HARD_TIMEOUT_MS", 900_000),
  maxAttempts: num("CURSOR_MAX_ATTEMPTS", 3),
  /** Force first mock attempt to fail with network (for E2E retry demo) */
  mockFailFirst: process.env.RELAY_MOCK_FAIL_FIRST === "1",
  root: findRoot(),
  get dataDir() {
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
