#!/usr/bin/env node
/**
 * Run A/B quality arms against a live Relay server (sequential — respects per-IP run slot).
 *
 * Usage:
 *   node scripts/ab-quality-run.mjs [--base https://127.0.0.1:3000] [--variants control,gate,scope,scaffold,process]
 *
 * Env:
 *   RELAY_AB_BASE_URL  default https://127.0.0.1:3000
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "output", "ab-quality");
fs.mkdirSync(outDir, { recursive: true });

const IDEA =
  "幫我做一個賣車／車商服務 Landing Page：hero、三個服務賣點、可提交賞車諮詢的 CTA；名單要能留存。";
const CLARIFY =
  "品牌用沉穩深綠＋暖橘點綴即可。要社會證明與車款圖區。表單留姓名電話與留言，送出後可再查看名單。確認開始建置。";

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}

const base = (arg("--base", process.env.RELAY_AB_BASE_URL || "https://127.0.0.1:3000")).replace(/\/$/, "");
const variants = String(arg("--variants", "control,gate,scope,scaffold,process"))
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const cookieJar = path.join(outDir, "cookies.txt");
try {
  fs.unlinkSync(cookieJar);
} catch {
  /* ok */
}

async function api(method, urlPath, body) {
  const url = `${base}${urlPath}`;
  const headers = { "content-type": "application/json" };
  // curl for cookie jar reliability with Next Set-Cookie
  const args = ["-sS", "-k", "-c", cookieJar, "-b", cookieJar, "-X", method, url, "-H", "Content-Type: application/json"];
  if (body !== undefined) args.push("-d", JSON.stringify(body));
  const r = spawnSync("curl", args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  if (r.status !== 0) {
    throw new Error(`curl ${method} ${urlPath} failed: ${r.stderr || r.stdout}`);
  }
  const text = r.stdout || "";
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

function scoreWorkspace(workspacePath, label) {
  const r = spawnSync(
    process.execPath,
    [path.join(root, "scripts/ab-quality-score.mjs"), workspacePath, label],
    { encoding: "utf8" }
  );
  try {
    return JSON.parse(r.stdout || "{}");
  } catch {
    return { label, error: r.stderr || r.stdout, total: 0 };
  }
}

async function waitReady(projectId, timeoutMs = 40 * 60 * 1000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const data = await api("GET", `/api/projects/${projectId}`);
    const status = data?.project?.status || data?.status;
    if (status === "ready" || status === "failed" || status === "cancelled") {
      return data.project || data;
    }
    await sleep(8000);
  }
  throw new Error(`timeout waiting for ${projectId}`);
}

async function runArm(variant) {
  console.log(`\n=== A/B arm: ${variant} ===`);
  const created = await api("POST", "/api/projects", {
    title: `AB ${variant} landing`,
    abVariant: variant,
  });
  const project = created.project;
  if (!project?.id) throw new Error(`create failed: ${JSON.stringify(created)}`);
  const id = project.id;
  console.log(`project ${id}`);

  // Idea → clarify
  await api("POST", `/api/projects/${id}/messages`, { text: IDEA });
  // Wait for clarify to settle into awaiting_confirm with questions
  for (let i = 0; i < 45; i++) {
    const p = await api("GET", `/api/projects/${id}`);
    const st = p?.project?.status;
    const msgs = await api("GET", `/api/projects/${id}/messages`);
    const mike = (msgs.messages || msgs || []).filter?.((m) => m.role === "mike") || [];
    const lastMike = mike[mike.length - 1];
    const live = (() => {
      try {
        return JSON.parse(lastMike?.activity_json || "{}").live;
      } catch {
        return false;
      }
    })();
    if (st === "awaiting_confirm" && lastMike && live === false && (lastMike.body || "").length > 40) {
      break;
    }
    await sleep(4000);
  }

  // Clarify answer that also confirms (phrase triggers confirm path)
  await api("POST", `/api/projects/${id}/messages`, { text: CLARIFY });

  // Also hit confirm endpoint in case chat phrase didn't start run
  for (let i = 0; i < 30; i++) {
    const conf = await api("POST", `/api/projects/${id}/confirm`, {});
    if (conf.runId || conf.ok) break;
    if (conf.error?.code === "concurrency_limited" || /concurrency/i.test(JSON.stringify(conf))) {
      console.log("confirm slot busy — waiting…");
      await sleep(15000);
      continue;
    }
    // already running / ready
    break;
  }

  const finished = await waitReady(id);
  const workspace = path.join(root, "workspaces", id);
  const score = scoreWorkspace(workspace, variant);
  const row = {
    variant,
    projectId: id,
    status: finished.status,
    score,
    workspace,
    finishedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(outDir, `${variant}.json`), JSON.stringify(row, null, 2));
  console.log(`arm ${variant} → status=${finished.status} score=${score.total}/20 pass=${score.passGate}`);
  return row;
}

const results = [];
for (const v of variants) {
  try {
    results.push(await runArm(v));
  } catch (e) {
    const err = { variant: v, error: e instanceof Error ? e.message : String(e) };
    results.push(err);
    fs.writeFileSync(path.join(outDir, `${v}.json`), JSON.stringify(err, null, 2));
    console.error(err);
  }
}

const lines = [
  `# A/B quality report`,
  ``,
  `- Idea: ${IDEA}`,
  `- Base: ${base}`,
  `- When: ${new Date().toISOString()}`,
  ``,
  `| Variant | Status | Total /20 | Research | Structure | Media | Persist | Polish | Gate pass |`,
  `|---------|--------|-----------|----------|-----------|-------|---------|--------|-----------|`,
];
for (const r of results) {
  if (r.error) {
    lines.push(`| ${r.variant} | ERROR | — | — | — | — | — | — | ${r.error.slice(0, 40)} |`);
    continue;
  }
  const s = r.score || {};
  lines.push(
    `| ${r.variant} | ${r.status} | **${s.total ?? "?"}** | ${s.research ?? ""} | ${s.structure ?? ""} | ${s.media ?? ""} | ${s.persistence ?? ""} | ${s.polish ?? ""} | ${s.passGate ? "yes" : "no"} |`
  );
}
lines.push(``);
lines.push(`## Interpretation`);
lines.push(`- Compare each treatment total vs **control**.`);
lines.push(`- \`gate\` should raise research/structure if remediation ran.`);
lines.push(`- \`scope\` should expand scope.md Build and often structure.`);
lines.push(`- \`scaffold\` should raise polish/structure from day-one skeleton.`);
lines.push(`- \`process\` should raise research + preview fidelity given longer budget.`);
lines.push(``);

const reportPath = path.join(outDir, "REPORT.md");
fs.writeFileSync(reportPath, lines.join("\n"));
fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify(results, null, 2));
console.log(`\nWrote ${reportPath}`);
