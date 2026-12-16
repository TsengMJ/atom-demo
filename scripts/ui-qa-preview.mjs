#!/usr/bin/env node
/**
 * Manual helper: browser QA against a Relay Preview URL (desktop + ~390 H5).
 * Prefer the in-process path in apps/web/src/lib/ui-qa.ts during implement.
 *
 * Usage:
 *   node scripts/ui-qa-preview.mjs --url 'https://127.0.0.1:3000/api/projects/ID/app/index.html?share=TOKEN'
 *   node scripts/ui-qa-preview.mjs --project ID --share TOKEN [--outDir DIR]
 *
 * Env: RELAY_PUBLIC_ORIGIN / RELAY_UI_QA_ORIGIN, RELAY_PWCLI, CODEX_HOME
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--") && a.includes("=")) {
      const [k, ...rest] = a.slice(2).split("=");
      out[k] = rest.join("=");
      continue;
    }
    if (a === "--project") out.project = argv[++i];
    else if (a === "--share") out.share = argv[++i];
    else if (a === "--workspace" || a === "--outDir") out.outDir = argv[++i];
    else if (a === "--url") out.url = argv[++i];
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function resolvePwCli() {
  const candidates = [
    process.env.RELAY_PWCLI,
    process.env.PWCLI,
    path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "skills/playwright/scripts/playwright_cli.sh"),
    path.join(os.homedir(), ".codex/skills/playwright/scripts/playwright_cli.sh"),
  ].filter(Boolean);
  for (const p of candidates) if (fs.existsSync(p)) return p;
  return null;
}

function parseResult(stdout) {
  const marker = "### Result";
  const idx = stdout.indexOf(marker);
  if (idx < 0) return null;
  const after = stdout.slice(idx + marker.length).replace(/^\r?\n/, "");
  const end = after.search(/\n### /);
  const block = (end >= 0 ? after.slice(0, end) : after).trim();
  try {
    return JSON.parse(block);
  } catch {
    return null;
  }
}

const METRICS = `() => {
  const de = document.documentElement;
  const body = document.body;
  const text = (body?.innerText || "").replace(/\\s+/g, " ").trim();
  const viewport = document.querySelector('meta[name="viewport"]');
  return {
    title: document.title || "",
    cw: de.clientWidth, ch: de.clientHeight, sw: de.scrollWidth, sh: de.scrollHeight,
    overflowX: de.scrollWidth > de.clientWidth + 2,
    textLen: text.length, textSample: text.slice(0, 240),
    hasViewportMeta: !!viewport,
    bodyChildCount: body ? body.children.length : 0,
  };
}`;

const args = parseArgs(process.argv.slice(2));
if (args.help || (!args.url && !args.project)) {
  console.log(`Usage:
  node scripts/ui-qa-preview.mjs --url <previewUrl>
  node scripts/ui-qa-preview.mjs --project <id> --share <token>
`);
  process.exit(args.help ? 0 : 1);
}

const origin = (process.env.RELAY_UI_QA_ORIGIN || process.env.RELAY_PUBLIC_ORIGIN || "https://127.0.0.1:3000").replace(
  /\/$/,
  ""
);
let url = args.url;
if (!url) {
  const q = args.share ? `?share=${encodeURIComponent(args.share)}` : "";
  url = `${origin}/api/projects/${args.project}/app/index.html${q}`;
}

const pwcli = resolvePwCli();
if (!pwcli) {
  console.error("playwright-cli not found (set RELAY_PWCLI)");
  process.exit(2);
}

const outDir = args.outDir || path.join(root, "tmp-ui-qa");
fs.mkdirSync(outDir, { recursive: true });
const configPath = path.join(root, ".playwright", "cli.config.json");
const session = `relay-uiqa-manual-${Date.now().toString(36)}`;

async function run(cliArgs) {
  try {
    const { stdout, stderr } = await execFileAsync(pwcli, [`-s=${session}`, ...cliArgs], {
      cwd: root,
      timeout: 90_000,
      maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, PLAYWRIGHT_CLI_SESSION: session },
    });
    return { stdout: String(stdout || ""), stderr: String(stderr || ""), code: 0 };
  } catch (e) {
    return {
      stdout: String(e.stdout || ""),
      stderr: String(e.stderr || e.message || ""),
      code: typeof e.code === "number" ? e.code : 1,
    };
  }
}

const issues = [];
const viewports = {};
try {
  await run(["open", url, `--config=${configPath}`, "--idle-timeout=120000"]);
  await new Promise((r) => setTimeout(r, 1000));
  for (const [name, w, h] of [
    ["desktop", 1280, 800],
    ["mobile", 390, 844],
  ]) {
    await run(["resize", String(w), String(h)]);
    await new Promise((r) => setTimeout(r, 400));
    const ev = await run(["eval", "--format=json", METRICS]);
    const m = parseResult(ev.stdout);
    viewports[name] = m;
    if (!m) {
      issues.push({ viewport: name, code: "load_failed", message: "no metrics" });
      continue;
    }
    if (m.overflowX) issues.push({ viewport: name, code: "horizontal_overflow", message: `${m.sw}>${m.cw}` });
    if (!m.hasViewportMeta) issues.push({ viewport: name, code: "missing_viewport_meta", message: "no viewport meta" });
    if (m.textLen < 12 && m.bodyChildCount < 2) {
      issues.push({ viewport: name, code: "empty_body", message: "empty" });
    }
    const shot = path.join(outDir, `${name}.png`);
    await run(["screenshot", "--filename", shot]);
  }
} finally {
  await run(["close"]);
}

const report = { ok: issues.length === 0, url, issues, viewports, at: new Date().toISOString() };
fs.writeFileSync(path.join(outDir, "ui-qa.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);
