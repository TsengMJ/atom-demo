import fs from "node:fs/promises";
import path from "node:path";

export type GenerateAssetInput = {
  prompt: string;
  outPath: string;
  model?: string;
  token?: string;
  mock?: boolean;
};

export type GenerateAssetResult =
  | { ok: true; path: string; mock: boolean }
  | { ok: false; message: string };

/** Minimal valid 1x1 PNG */
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

export async function generateImage(input: GenerateAssetInput): Promise<GenerateAssetResult> {
  const model = input.model || process.env.HF_IMAGE_MODEL || "black-forest-labs/FLUX.1-schnell";
  const token = input.token ?? process.env.HF_TOKEN;
  const mock = input.mock ?? (process.env.RELAY_MOCK_HF === "1" || !token);

  await fs.mkdir(path.dirname(input.outPath), { recursive: true });

  if (mock) {
    // Write a tiny PNG placeholder tagged as mock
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
