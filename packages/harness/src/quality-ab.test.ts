import { describe, expect, it } from "vitest";
import {
  parseQualityAbVariant,
  scoreWorkspaceQuality,
  thickBuildLines,
  qualityAbPromptBlock,
} from "./quality-ab";
import { buildClarifyQuestions, buildScopeFromConversation } from "./clarify";

describe("quality-ab", () => {
  it("parses variants", () => {
    expect(parseQualityAbVariant("gate")).toBe("gate");
    expect(parseQualityAbVariant("nope")).toBe("control");
  });

  it("thick scope expands build and changes Q3", () => {
    const thin = buildScopeFromConversation("幫我做車商 Landing", [], "control");
    const thick = buildScopeFromConversation("幫我做車商 Landing", [], "scope");
    expect(thick.build.length).toBeGreaterThan(thin.build.length);
    expect(thick.build.join(" ")).toMatch(/社會證明|首屏/);
    const qs = buildClarifyQuestions("幫我做車商 Landing", "scope");
    expect(qs[2]).toMatch(/上線|社會證明|品牌/);
  });

  it("gate prompt mentions research checklist", () => {
    expect(qualityAbPromptBlock("gate")).toMatch(/presentation-research/);
    expect(qualityAbPromptBlock("control")).toBe("");
  });

  it("scores richer workspaces higher", () => {
    const weak = scoreWorkspaceQuality({
      researchMd: "",
      appTsx: "<div>form<input/></div>",
      assetFilenames: [],
      backendSrcBlob: "",
      hasFrontendDist: false,
    });
    const strong = scoreWorkspaceQuality({
      researchMd: `# Research
- https://www.tesla.com
- https://www.porsche.com
決策：full-bleed hero、字體 Fraunces、三服務卡＋社會證明、CTA 表單。
layout typography motion
`,
      appTsx: `<nav/><section className="hero"/><section/><section/><section/><footer/>
success error empty loading
<img src="hero.jpg"/><img src="fleet-1.jpg"/>
apiFetch getApiBase /backend
`,
      stylesCss: `@import url("https://fonts.googleapis.com/css2?family=Fraunces");
@keyframes rise { from { opacity: 0 } }
.hero { background: linear-gradient(#000, #333); animation: rise 1s; }
`,
      assetFilenames: ["hero.jpg", "fleet-1.jpg", "fleet-2.jpg", "hero.mp4"],
      backendSrcBlob: `express(); writeFile; saveDb; app.listen; /api/items`,
      hasFrontendDist: true,
      frontendSrcBlob: "nav footer section section section hero",
    });
    expect(strong.total).toBeGreaterThan(weak.total);
    expect(strong.passGate).toBe(true);
    expect(weak.passGate).toBe(false);
  });

  it("thickBuildLines covers landing", () => {
    expect(thickBuildLines("landing").join(" ")).toMatch(/影像|表單/);
  });
});
