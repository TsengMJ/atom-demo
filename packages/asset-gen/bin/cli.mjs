#!/usr/bin/env node
import { generateImage } from "../src/index.ts";
import path from "node:path";
import fs from "node:fs";

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}

const projectId = arg("--project", "");
const prompt = arg("--prompt", "minimal app icon, flat, gray");
const filename = arg("--filename", "icon.png");
const root = process.env.RELAY_WORKSPACES_ROOT || path.resolve(process.cwd(), "../../workspaces");
const outPath = path.join(root, projectId || "unknown", "assets", filename);

const result = await generateImage({ prompt, outPath });
if (!result.ok) {
  console.error(result.message);
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, path: result.path, mock: result.mock }));
if (projectId) {
  const meta = path.join(root, projectId, "assets", ".last-gen.json");
  fs.mkdirSync(path.dirname(meta), { recursive: true });
  fs.writeFileSync(meta, JSON.stringify({ filename, prompt, path: result.path, at: new Date().toISOString() }));
}
