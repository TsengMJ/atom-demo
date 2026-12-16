import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

export type GenerateAssetInput = {
  prompt: string;
  outPath: string;
  model?: string;
  token?: string;
  mock?: boolean;
};

export type HiggsfieldGenerateInput = {
  prompt: string;
  outPath: string;
  /** Default: text2image_soul_v2 (cheap Soul 2.0). */
  model?: string;
  /** Default: 1.5k (cheapest quality tier). */
  quality?: string;
  /** Default: 16:9 for heroes; use 1:1 for icons. */
  aspectRatio?: string;
  waitTimeout?: string;
};

export type GenerateAssetResult =
  | { ok: true; path: string; mock: boolean }
  | { ok: false; message: string };

/** Minimal valid 1×1 PNG */
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function runCommand(
  cmd: string,
  args: string[],
  opts?: { timeoutMs?: number }
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer =
      opts?.timeoutMs && opts.timeoutMs > 0
        ? setTimeout(() => {
            child.kill("SIGTERM");
            reject(new Error(`timeout after ${opts.timeoutMs}ms`));
          }, opts.timeoutMs)
        : null;
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

/** Hugging Face Inference fallback (or tiny mock placeholder). */
export async function generateImage(input: GenerateAssetInput): Promise<GenerateAssetResult> {
  const model = input.model || process.env.HF_IMAGE_MODEL || "black-forest-labs/FLUX.1-schnell";
  const token = input.token ?? process.env.HF_TOKEN;
  const mock = input.mock ?? (process.env.RELAY_MOCK_HF === "1" || !token);

  await fs.mkdir(path.dirname(input.outPath), { recursive: true });

  if (mock) {
    await fs.writeFile(input.outPath, TINY_PNG);
    return { ok: true, path: input.outPath, mock: true };
  }

  try {
    const res = await fetch(`https://api-inference.huggingface.co/models/${model}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inputs: input.prompt }),
    });
    if (!res.ok) {
      const text = await res.text();
      return { ok: false, message: `HF ${res.status}: ${text.slice(0, 200)}` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(input.outPath, buf);
    return { ok: true, path: input.outPath, mock: false };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Cheap Higgsfield path via logged-in CLI.
 * Defaults: Soul 2.0 (`text2image_soul_v2`) @ 1.5k — ~0.12 credits.
 */
export async function generateHiggsfieldImage(
  input: HiggsfieldGenerateInput
): Promise<GenerateAssetResult> {
  const model =
    input.model || process.env.RELAY_HF_MODEL || process.env.HIGGSFIELD_MODEL || "text2image_soul_v2";
  const quality = input.quality || process.env.RELAY_HF_QUALITY || "1.5k";
  const aspectRatio = input.aspectRatio || process.env.RELAY_HF_ASPECT || "16:9";
  const waitTimeout = input.waitTimeout || process.env.RELAY_HF_WAIT_TIMEOUT || "5m";

  await fs.mkdir(path.dirname(input.outPath), { recursive: true });

  let probe: { code: number; stdout: string; stderr: string };
  try {
    probe = await runCommand("higgsfield", ["version"], { timeoutMs: 15_000 });
  } catch (e) {
    return {
      ok: false,
      message: `higgsfield CLI unavailable: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
  if (probe.code !== 0) {
    return { ok: false, message: `higgsfield CLI probe failed: ${probe.stderr.slice(0, 200)}` };
  }

  let created: { code: number; stdout: string; stderr: string };
  try {
    created = await runCommand(
      "higgsfield",
      [
        "generate",
        "create",
        model,
        "--prompt",
        input.prompt,
        "--quality",
        quality,
        "--aspect_ratio",
        aspectRatio,
        "--wait",
        "--wait-timeout",
        waitTimeout,
        "--json",
      ],
      { timeoutMs: 6 * 60_000 }
    );
  } catch (e) {
    return {
      ok: false,
      message: `higgsfield generate failed: ${e instanceof Error ? e.message : String(e)}`,
    };
  }

  if (created.code !== 0) {
    const detail = (created.stderr || created.stdout).trim().slice(0, 300);
    return { ok: false, message: `higgsfield generate exit ${created.code}: ${detail}` };
  }

  let resultUrl = "";
  try {
    const parsed = JSON.parse(created.stdout) as
      | Array<{ result_url?: string; status?: string }>
      | { result_url?: string; status?: string };
    const job = Array.isArray(parsed) ? parsed[0] : parsed;
    resultUrl = job?.result_url || "";
    if (!resultUrl) {
      return { ok: false, message: "higgsfield returned no result_url" };
    }
  } catch {
    return { ok: false, message: `higgsfield JSON parse failed: ${created.stdout.slice(0, 200)}` };
  }

  try {
    const res = await fetch(resultUrl);
    if (!res.ok) {
      return { ok: false, message: `download ${res.status} from result_url` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2000) {
      return { ok: false, message: `downloaded image too small (${buf.length} bytes)` };
    }
    await fs.writeFile(input.outPath, buf);
    return { ok: true, path: input.outPath, mock: false };
  } catch (e) {
    return {
      ok: false,
      message: `download failed: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}
