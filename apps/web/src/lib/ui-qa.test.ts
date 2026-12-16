import { describe, expect, it } from "vitest";
import {
  issuesFromMetrics,
  parseCliJsonResult,
  previewAppUrl,
  uiQaNeedsRemediation,
  type UiQaReport,
  type UiQaViewportMetrics,
} from "./ui-qa";

function metrics(partial: Partial<UiQaViewportMetrics>): UiQaViewportMetrics {
  return {
    title: "Demo",
    url: "https://127.0.0.1:3000/api/projects/x/app/index.html",
    cw: 390,
    ch: 844,
    sw: 390,
    sh: 1200,
    overflowX: false,
    textLen: 200,
    textSample: "Welcome to the product hero CTA",
    hasViewportMeta: true,
    viewportContent: "width=device-width, initial-scale=1",
    bodyChildCount: 5,
    fixedOverflow: [],
    ...partial,
  };
}

describe("parseCliJsonResult", () => {
  it("extracts JSON after ### Result", () => {
    const stdout = `### Page\n- ok\n### Result\n{"sw":400,"cw":390}\n### Ran Playwright code\n`;
    expect(parseCliJsonResult(stdout)).toEqual({ sw: 400, cw: 390 });
  });

  it("returns null when missing", () => {
    expect(parseCliJsonResult("no result here")).toBeNull();
  });
});

describe("issuesFromMetrics", () => {
  it("flags horizontal overflow", () => {
    const issues = issuesFromMetrics("mobile", metrics({ overflowX: true, sw: 520, cw: 390 }));
    expect(issues.some((i) => i.code === "horizontal_overflow")).toBe(true);
  });

  it("flags missing viewport meta", () => {
    const issues = issuesFromMetrics("desktop", metrics({ hasViewportMeta: false }));
    expect(issues.some((i) => i.code === "missing_viewport_meta")).toBe(true);
  });

  it("flags empty body", () => {
    const issues = issuesFromMetrics(
      "desktop",
      metrics({ textLen: 0, textSample: "", bodyChildCount: 0 })
    );
    expect(issues.some((i) => i.code === "empty_body")).toBe(true);
  });

  it("flags error/blank copy", () => {
    const issues = issuesFromMetrics(
      "desktop",
      metrics({ textLen: 18, textSample: "App build not ready", bodyChildCount: 1 })
    );
    expect(issues.some((i) => i.code === "error_blank")).toBe(true);
  });

  it("passes a healthy page", () => {
    expect(issuesFromMetrics("mobile", metrics({}))).toEqual([]);
  });
});

describe("uiQaNeedsRemediation", () => {
  it("ignores cli_unavailable and load_failed", () => {
    const report: UiQaReport = {
      ok: false,
      url: "x",
      origin: "y",
      issues: [
        { viewport: "any", code: "cli_unavailable", message: "missing" },
        { viewport: "any", code: "load_failed", message: "ECONNREFUSED" },
      ],
      viewports: {},
      screenshots: [],
      at: new Date().toISOString(),
    };
    expect(uiQaNeedsRemediation(report)).toBe(false);
  });

  it("requires remediation for overflow", () => {
    const report: UiQaReport = {
      ok: false,
      url: "x",
      origin: "y",
      issues: [{ viewport: "mobile", code: "horizontal_overflow", message: "overflow" }],
      viewports: {},
      screenshots: [],
      at: new Date().toISOString(),
    };
    expect(uiQaNeedsRemediation(report)).toBe(true);
  });
});

describe("previewAppUrl", () => {
  it("includes share token", () => {
    const prev = process.env.RELAY_PUBLIC_ORIGIN;
    process.env.RELAY_PUBLIC_ORIGIN = "https://relay.example";
    expect(previewAppUrl("proj1", "tok")).toBe(
      "https://relay.example/api/projects/proj1/app/index.html?share=tok"
    );
    if (prev === undefined) delete process.env.RELAY_PUBLIC_ORIGIN;
    else process.env.RELAY_PUBLIC_ORIGIN = prev;
  });
});
