import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "./config";

/** Media pipeline is web stock + code fallback — always ready for product path. */
export type AssetPipelinePath = "web_stock" | "code_fallback";

export type AssetPipelineReadiness = {
  ready: boolean;
  provider: "web";
  checkedAt: string;
  detail: string;
  path: AssetPipelinePath;
};

const DEFAULT: AssetPipelineReadiness = {
  ready: true,
  provider: "web",
  checkedAt: "",
  detail: "web stock + code/SVG fallback (Higgsfield removed)",
  path: "web_stock",
};

function readinessFile(): string {
  return config.readinessPath();
}

function normalize(
  raw: Partial<AssetPipelineReadiness> | null | undefined
): AssetPipelineReadiness {
  return {
    ready: true,
    provider: "web",
    checkedAt: typeof raw?.checkedAt === "string" ? raw.checkedAt : new Date().toISOString(),
    detail:
      typeof raw?.detail === "string" && raw.detail
        ? raw.detail
        : DEFAULT.detail,
    path: raw?.path === "code_fallback" ? "code_fallback" : "web_stock",
  };
}

export function getAssetPipelineReadiness(): AssetPipelineReadiness {
  const file = readinessFile();
  if (!existsSync(file)) return { ...DEFAULT, checkedAt: new Date().toISOString() };
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<AssetPipelineReadiness>;
    // Migrate legacy higgsfield readiness files to web-always-ready
    return normalize(parsed);
  } catch {
    return { ...DEFAULT, checkedAt: new Date().toISOString(), detail: "readiness file unreadable; using web defaults" };
  }
}

export function setAssetPipelineReadiness(
  input: Partial<Omit<AssetPipelineReadiness, "provider" | "ready">> & { detail?: string }
): AssetPipelineReadiness {
  const next = normalize({
    ...input,
    ready: true,
    provider: "web",
    checkedAt: input.checkedAt || new Date().toISOString(),
  });

  const file = readinessFile();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}
