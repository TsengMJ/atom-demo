import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "./config";

export type AssetPipelinePath = "headless_cli" | "cursor_runner" | "ide_mcp_only";

export type AssetPipelineReadiness = {
  ready: boolean;
  provider: "higgsfield";
  checkedAt: string;
  detail: string;
  path: AssetPipelinePath;
};

const DEFAULT: AssetPipelineReadiness = {
  ready: false,
  provider: "higgsfield",
  checkedAt: "",
  detail: "not checked",
  path: "headless_cli",
};

function readinessFile(): string {
  return config.readinessPath();
}

function normalize(
  raw: Partial<AssetPipelineReadiness> | null | undefined
): AssetPipelineReadiness {
  const pathKind: AssetPipelinePath =
    raw?.path === "cursor_runner" || raw?.path === "ide_mcp_only" || raw?.path === "headless_cli"
      ? raw.path
      : "headless_cli";

  let ready = Boolean(raw?.ready);
  // ide_mcp_only alone must never mark the headless pipeline ready
  if (pathKind === "ide_mcp_only") ready = false;

  return {
    ready,
    provider: "higgsfield",
    checkedAt: typeof raw?.checkedAt === "string" ? raw.checkedAt : "",
    detail: typeof raw?.detail === "string" ? raw.detail : DEFAULT.detail,
    path: pathKind,
  };
}

export function getAssetPipelineReadiness(): AssetPipelineReadiness {
  const file = readinessFile();
  if (!existsSync(file)) return { ...DEFAULT };
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<AssetPipelineReadiness>;
    return normalize(parsed);
  } catch {
    return { ...DEFAULT, detail: "readiness file unreadable" };
  }
}

export function setAssetPipelineReadiness(
  input: Omit<AssetPipelineReadiness, "provider"> & { provider?: "higgsfield" }
): AssetPipelineReadiness {
  const next = normalize({
    ...input,
    provider: "higgsfield",
    checkedAt: input.checkedAt || new Date().toISOString(),
  });

  const file = readinessFile();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}
