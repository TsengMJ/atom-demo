/**
 * Post-implement browser QA for Relay Preview (desktop Web + ~390 H5).
 * Drives a real Chromium session via playwright-cli (computer-use style checks).
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { config } from "./config";

const execFileAsync = promisify(execFile);

export type UiQaViewport = "desktop" | "mobile";

export type UiQaIssueCode =
  | "load_failed"
  | "horizontal_overflow"
  | "empty_body"
  | "error_blank"
  | "missing_viewport_meta"
  | "fixed_element_overflow"
  | "cli_unavailable";

export type UiQaIssue = {
  viewport: UiQaViewport | "any";
  code: UiQaIssueCode;
  message: string;
  detail?: Record<string, unknown>;
};

export type UiQaViewportMetrics = {
  title: string;
  url: string;
  cw: number;
  ch: number;
  sw: number;
  sh: number;
  overflowX: boolean;
  textLen: number;
  textSample: string;
  hasViewportMeta: boolean;
  viewportContent: string | null;
  bodyChildCount: number;
  fixedOverflow: Array<{ tag: string; id: string; className: string; right: number; left: number }>;
};

export type UiQaReport = {
  ok: boolean;
  skipped?: string;
  url: string;
  origin: string;
  issues: UiQaIssue[];
  viewports: Partial<Record<UiQaViewport, UiQaViewportMetrics>>;
  screenshots: Array<{ viewport: UiQaViewport; path: string }>;
  at: string;
  session?: string;
};

const DESKTOP = { name: "desktop" as const, w: 1280, h: 800 };
const MOBILE = { name: "mobile" as const, w: 390, h: 844 };

const PAGE_METRICS_FN = `() => {
  const de = document.documentElement;
  const body = document.body;
  const text = (body?.innerText || "").replace(/\\s+/g, " ").trim();
  const fixedOverflow = [];
  for (const el of document.querySelectorAll("*")) {
    const s = getComputedStyle(el);
    if (s.position !== "fixed" && s.position !== "sticky") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    if (r.right > window.innerWidth + 2 || r.left < -2) {
      fixedOverflow.push({
        tag: el.tagName,
        id: el.id || "",
        className: String(el.className || "").slice(0, 80),
        right: Math.round(r.right),
        left: Math.round(r.left),
      });
      if (fixedOverflow.length >= 5) break;
    }
  }
  const viewport = document.querySelector('meta[name="viewport"]');
  return {
    title: document.title || "",
    url: location.href,
    cw: de.clientWidth,
    ch: de.clientHeight,
    sw: de.scrollWidth,
    sh: de.scrollHeight,
    overflowX: de.scrollWidth > de.clientWidth + 2,
    textLen: text.length,
    textSample: text.slice(0, 240),
    hasViewportMeta: !!viewport,
    viewportContent: viewport ? viewport.getAttribute("content") : null,
    bodyChildCount: body ? body.children.length : 0,
    fixedOverflow,
  };
}`;

export function uiQaEnabled(): boolean {
  if (process.env.RELAY_UI_QA === "0") return false;
  if (config.mockCursor) return false;
  return true;
}

export function previewOrigin(): string {
  const raw =
    process.env.RELAY_UI_QA_ORIGIN ||
    process.env.RELAY_PUBLIC_ORIGIN ||
    "https://127.0.0.1:3000";
  return raw.replace(/\/$/, "");
}

export function previewAppUrl(projectId: string, shareToken: string): string {
  const origin = previewOrigin();
  const q = shareToken ? `?share=${encodeURIComponent(shareToken)}` : "";
  return `${origin}/api/projects/${projectId}/app/index.html${q}`;
}

export function resolvePlaywrightCli(): string | null {
  const candidates = [
    process.env.RELAY_PWCLI,
    process.env.PWCLI,
    path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "skills/playwright/scripts/playwright_cli.sh"),
    path.join(os.homedir(), ".codex/skills/playwright/scripts/playwright_cli.sh"),
    path.join(os.homedir(), ".codex/vendor_imports/skills/skills/.curated/playwright/scripts/playwright_cli.sh"),
  ].filter(Boolean) as string[];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function parseCliJsonResult(stdout: string): unknown | null {
  const marker = "### Result";
  const idx = stdout.indexOf(marker);
  if (idx < 0) return null;
  const after = stdout.slice(idx + marker.length).replace(/^\r?\n/, "");
  const end = after.search(/\n### /);
  const block = (end >= 0 ? after.slice(0, end) : after).trim();
  if (!block) return null;
  try {
    return JSON.parse(block);
  } catch {
    return null;
  }
}

export function issuesFromMetrics(
  viewport: UiQaViewport,
  metrics: UiQaViewportMetrics
): UiQaIssue[] {
  const issues: UiQaIssue[] = [];
  if (metrics.overflowX) {
    issues.push({
      viewport,
      code: "horizontal_overflow",
      message: `Horizontal overflow at ${viewport} (${metrics.sw}px content > ${metrics.cw}px viewport)`,
      detail: { sw: metrics.sw, cw: metrics.cw },
    });
  }
  if (!metrics.hasViewportMeta) {
    issues.push({
      viewport,
      code: "missing_viewport_meta",
      message: "Missing <meta name=\"viewport\"> — mobile Preview will not scale correctly",
    });
  }
  const sample = metrics.textSample || "";
  const looksError =
    metrics.textLen < 80 &&
    /error|exception|cannot get|failed to|not found|app build not ready|something went wrong|500|404/i.test(
      sample
    );
  if (looksError) {
    issues.push({
      viewport,
      code: "error_blank",
      message: `Page looks like an error/blank state at ${viewport}: "${sample.slice(0, 120)}"`,
      detail: { textSample: sample },
    });
  } else if (metrics.textLen < 12 && metrics.bodyChildCount < 2) {
    issues.push({
      viewport,
      code: "empty_body",
      message: `Near-empty page body at ${viewport} (textLen=${metrics.textLen})`,
      detail: { textLen: metrics.textLen, bodyChildCount: metrics.bodyChildCount },
    });
  }
  if (metrics.fixedOverflow?.length) {
    issues.push({
      viewport,
      code: "fixed_element_overflow",
      message: `Fixed/sticky element(s) overflow the ${viewport} viewport`,
      detail: { elements: metrics.fixedOverflow },
    });
  }
  return issues;
}

export function formatUiQaRemediationPrompt(report: UiQaReport, idea: string): string {
  const lines = [
    `BROWSER QA REMEDIATION (Relay ran real Chromium against Preview after implement).`,
    `Idea: ${idea}`,
    `Preview URL checked: ${report.url}`,
    `Fix ONLY the layout/UX issues below. Keep working API wiring and product flows.`,
    `After fixes: frontend must still build (cd frontend && npm run build).`,
    ``,
    `Issues (${report.issues.length}):`,
    ...report.issues.map(
      (iss, i) =>
        `${i + 1}. [${iss.viewport}/${iss.code}] ${iss.message}${
          iss.detail ? ` — ${JSON.stringify(iss.detail)}` : ""
        }`
    ),
    ``,
    `Mandatory checks when done:`,
    `- Desktop ~1280px AND mobile ~390px: no horizontal scroll, no clipped CTAs/text.`,
    `- <meta name="viewport" content="width=device-width, initial-scale=1"> on HTML entry.`,
    `- Fluid layout + @media (max-width: 768px); stack columns on small screens.`,
    `- Touch targets usable; do not rely on hover for core actions.`,
  ];
  return lines.join("\n");
}

type RunCliOpts = {
  pwcli: string;
  session: string;
  configPath: string;
  cwd: string;
  timeoutMs: number;
};

async function runPw(
  opts: RunCliOpts,
  args: string[]
): Promise<{ stdout: string; stderr: string; code: number }> {
  try {
    const { stdout, stderr } = await execFileAsync(
      opts.pwcli,
      [`-s=${opts.session}`, ...args],
      {
        cwd: opts.cwd,
        timeout: opts.timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
        env: {
          ...process.env,
          PLAYWRIGHT_CLI_SESSION: opts.session,
        },
      }
    );
    return { stdout: String(stdout || ""), stderr: String(stderr || ""), code: 0 };
  } catch (e: unknown) {
    const err = e as { stdout?: string; stderr?: string; code?: number; message?: string };
    return {
      stdout: String(err.stdout || ""),
      stderr: String(err.stderr || err.message || ""),
      code: typeof err.code === "number" ? err.code : 1,
    };
  }
}

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeReport(outDir: string, report: UiQaReport) {
  ensureDir(outDir);
  fs.writeFileSync(path.join(outDir, "ui-qa.json"), JSON.stringify(report, null, 2));
  const md = [
    `# UI QA Report`,
    ``,
    `- ok: **${report.ok}**`,
    `- url: ${report.url}`,
    `- at: ${report.at}`,
    report.skipped ? `- skipped: ${report.skipped}` : "",
    ``,
    `## Issues (${report.issues.length})`,
    ...(report.issues.length
      ? report.issues.map((i) => `- **${i.viewport}/${i.code}**: ${i.message}`)
      : ["- none"]),
    ``,
    `## Screenshots`,
    ...report.screenshots.map((s) => `- ${s.viewport}: \`${s.path}\``),
  ]
    .filter(Boolean)
    .join("\n");
  fs.writeFileSync(path.join(outDir, "ui-qa.md"), md);
}

export type RunPreviewUiQaInput = {
  projectId: string;
  shareToken: string;
  workspacePath: string;
  /** Repo root (for .playwright/cli.config.json). Defaults to config.root. */
  repoRoot?: string;
  signal?: AbortSignal;
};

/**
 * Open Preview in Chromium, check desktop + mobile, write `.relay/ui-qa.*`.
 */
export async function runPreviewUiQa(input: RunPreviewUiQaInput): Promise<UiQaReport> {
  const at = new Date().toISOString();
  const url = previewAppUrl(input.projectId, input.shareToken);
  const origin = previewOrigin();
  const outDir = path.join(input.workspacePath, ".relay");
  ensureDir(outDir);

  if (!uiQaEnabled()) {
    const report: UiQaReport = {
      ok: true,
      skipped: "RELAY_UI_QA=0 or mock cursor",
      url,
      origin,
      issues: [],
      viewports: {},
      screenshots: [],
      at,
    };
    writeReport(outDir, report);
    return report;
  }

  const pwcli = resolvePlaywrightCli();
  if (!pwcli) {
    const report: UiQaReport = {
      ok: false,
      skipped: "playwright-cli not found",
      url,
      origin,
      issues: [
        {
          viewport: "any",
          code: "cli_unavailable",
          message: "playwright-cli wrapper not found; set RELAY_PWCLI or install Codex playwright skill",
        },
      ],
      viewports: {},
      screenshots: [],
      at,
    };
    writeReport(outDir, report);
    return report;
  }

  const repoRoot = input.repoRoot || config.root;
  const configPath = path.join(repoRoot, ".playwright", "cli.config.json");
  if (!fs.existsSync(configPath)) {
    ensureDir(path.dirname(configPath));
    fs.writeFileSync(
      configPath,
      JSON.stringify({ browser: { contextOptions: { ignoreHTTPSErrors: true } } }, null, 2)
    );
  }

  const session = `relay-uiqa-${input.projectId.slice(0, 8)}-${Date.now().toString(36)}`;
  const shotDir = path.join(outDir, "ui-qa-shots");
  ensureDir(shotDir);

  const cli: RunCliOpts = {
    pwcli,
    session,
    configPath,
    cwd: repoRoot,
    timeoutMs: 90_000,
  };

  const report: UiQaReport = {
    ok: true,
    url,
    origin,
    issues: [],
    viewports: {},
    screenshots: [],
    at,
    session,
  };

  const throwIfAborted = () => {
    if (input.signal?.aborted) throw new Error("ui-qa aborted");
  };

  try {
    throwIfAborted();
    const opened = await runPw(cli, ["open", url, `--config=${configPath}`, "--idle-timeout=120000"]);
    if (opened.code !== 0) {
      report.ok = false;
      report.issues.push({
        viewport: "any",
        code: "load_failed",
        message: `Failed to open Preview: ${(opened.stderr || opened.stdout).slice(0, 400)}`,
      });
      writeReport(outDir, report);
      return report;
    }

    // Wait briefly for SPA hydrate
    await new Promise((r) => setTimeout(r, 1200));

    for (const vp of [DESKTOP, MOBILE]) {
      throwIfAborted();
      await runPw(cli, ["resize", String(vp.w), String(vp.h)]);
      await new Promise((r) => setTimeout(r, 400));

      const evalRes = await runPw(cli, ["eval", "--format=json", PAGE_METRICS_FN]);
      const parsed = parseCliJsonResult(evalRes.stdout) as UiQaViewportMetrics | null;
      if (!parsed || typeof parsed !== "object") {
        report.issues.push({
          viewport: vp.name,
          code: "load_failed",
          message: `Could not read page metrics at ${vp.name}`,
          detail: { stdoutTail: evalRes.stdout.slice(-500), stderr: evalRes.stderr.slice(0, 300) },
        });
        continue;
      }
      report.viewports[vp.name] = parsed;
      report.issues.push(...issuesFromMetrics(vp.name, parsed));

      const shotName = `${vp.name}.png`;
      const shotPath = path.join(shotDir, shotName);
      await runPw(cli, ["screenshot", "--filename", shotPath]);
      if (fs.existsSync(shotPath)) {
        report.screenshots.push({ viewport: vp.name, path: path.relative(input.workspacePath, shotPath) });
      }
    }
  } catch (e) {
    report.issues.push({
      viewport: "any",
      code: "load_failed",
      message: e instanceof Error ? e.message : String(e),
    });
  } finally {
    try {
      await runPw({ ...cli, timeoutMs: 15_000 }, ["close"]);
    } catch {
      /* ignore */
    }
  }

  report.ok = !uiQaNeedsRemediation(report);
  if (report.issues.some((i) => i.code === "cli_unavailable")) {
    report.skipped = report.skipped || "playwright-cli unavailable";
  }

  writeReport(outDir, report);
  return report;
}

/** Layout/UX findings Cursor should fix — not infra/tooling failures. */
export function uiQaNeedsRemediation(report: UiQaReport): boolean {
  const fixable: UiQaIssueCode[] = [
    "horizontal_overflow",
    "empty_body",
    "error_blank",
    "missing_viewport_meta",
    "fixed_element_overflow",
  ];
  return report.issues.some((i) => fixable.includes(i.code));
}
