#!/usr/bin/env node
/**
 * Score a Relay workspace for shippable-product heuristics (0–20).
 * Usage: node scripts/ab-quality-score.mjs <workspacePath> [label]
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Load TS via vitest/tsx isn't guaranteed — inline a JS port of the scorer for the runner.
function scoreWorkspaceQuality(files) {
  const notes = [];
  let research = 0;
  let structure = 0;
  let media = 0;
  let persistence = 0;
  let polish = 0;

  const researchMd = files.researchMd || "";
  if (researchMd.length > 200) {
    research += 1;
    notes.push("research: file present");
  }
  if (/https?:\/\//i.test(researchMd) || /參考|reference|amazon|shopify|notion|airbnb|stripe/i.test(researchMd)) {
    research += 1;
  }
  if (/decision|決策|將採用|layout|typography|motion|字體|動效/i.test(researchMd)) {
    research += 2;
  } else if (researchMd.length > 400) {
    research += 1;
  }
  research = Math.min(4, research);

  const ui = `${files.previewHtml || ""}\n${files.appTsx || ""}\n${files.frontendSrcBlob || ""}`;
  const uiLen = ui.length;
  if (uiLen > 4000) structure += 1;
  if (uiLen > 9000) structure += 1;
  if (/nav|navbar|導覽|header/i.test(ui) && /footer|頁尾/i.test(ui)) structure += 1;
  if ((ui.match(/<section/gi) || []).length >= 3) structure += 1;
  if (/hero|主視覺|full-?bleed/i.test(ui)) structure += 1;
  if (/empty|成功|錯誤|error|success|loading|載入/i.test(ui)) structure += 1;
  structure = Math.min(5, structure);

  const assets = files.assetFilenames || [];
  const realAssets = assets.filter((f) => /\.(jpe?g|png|webp|gif|mp4|webm)$/i.test(f));
  if (realAssets.length >= 1) media += 1;
  if (realAssets.length >= 3) media += 1;
  if (/\.mp4|\.webm/i.test(assets.join(" "))) media += 1;
  const wired = realAssets.filter((f) => ui.includes(f) || ui.includes(f.replace(/\.[^.]+$/, "")));
  if (wired.length >= 1) media += 1;
  if (wired.length >= 2) media += 1;
  media = Math.min(4, media);

  const backend = files.backendSrcBlob || "";
  if (/express|listen\(|\/api\//i.test(backend)) persistence += 1;
  if (/writeFile|db\.json|sqlite|saveDb|fs\./i.test(backend)) persistence += 1;
  if (/apiFetch|getApiBase|\/backend/i.test(ui)) persistence += 1;
  if (files.hasFrontendDist) persistence += 1;
  persistence = Math.min(4, persistence);

  const css = `${files.stylesCss || ""}\n${ui}`;
  if (/@import|fonts\.google|font-family:\s*["'](?!Segoe|ui-sans|system|Arial|sans-serif)/i.test(css)) {
    polish += 1;
  }
  if (/@keyframes|animation:|transition:/i.test(css)) polish += 1;
  if (/linear-gradient|radial-gradient|backdrop-filter/i.test(css)) polish += 1;
  if (!/簡易.*Demo|骨架：請改成/i.test(ui)) polish += 1;
  polish = Math.min(3, polish);

  const total = research + structure + media + persistence + polish;
  return {
    research,
    structure,
    media,
    persistence,
    polish,
    total,
    notes,
    passGate: total >= 12 && research >= 2 && structure >= 3,
  };
}

function read(p) {
  try {
    return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
  } catch {
    return "";
  }
}

function collectSrc(dir, max = 40) {
  if (!fs.existsSync(dir)) return "";
  const out = [];
  const walk = (d) => {
    if (out.length >= max) return;
    for (const name of fs.readdirSync(d)) {
      if (out.length >= max) return;
      const full = path.join(d, name);
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        if (name === "node_modules" || name === "dist") continue;
        walk(full);
      } else if (/\.(tsx?|jsx?|css|mjs|cjs)$/i.test(name)) {
        out.push(fs.readFileSync(full, "utf8").slice(0, 12000));
      }
    }
  };
  walk(dir);
  return out.join("\n");
}

const workspace = process.argv[2];
const label = process.argv[3] || path.basename(workspace || "");
if (!workspace) {
  console.error("Usage: node scripts/ab-quality-score.mjs <workspacePath> [label]");
  process.exit(1);
}

const assetsDir = path.join(workspace, "assets");
const assetFilenames = fs.existsSync(assetsDir)
  ? fs.readdirSync(assetsDir).filter((n) => fs.statSync(path.join(assetsDir, n)).isFile())
  : [];

const score = scoreWorkspaceQuality({
  researchMd: read(path.join(workspace, ".relay/presentation-research.md")),
  previewHtml: read(path.join(workspace, "preview.html")),
  appTsx: read(path.join(workspace, "frontend/src/App.tsx")),
  stylesCss: read(path.join(workspace, "frontend/src/styles.css")),
  assetFilenames,
  frontendSrcBlob: collectSrc(path.join(workspace, "frontend/src")),
  backendSrcBlob: collectSrc(path.join(workspace, "backend/src")),
  hasFrontendDist: fs.existsSync(path.join(workspace, "frontend/dist/index.html")),
});

const out = { label, workspace, ...score };
console.log(JSON.stringify(out, null, 2));
void require;
