import { describe, expect, it } from "vitest";
import {
  isScopeConfirmPhrase,
  buildClarifyQuestions,
  buildScopeFromConversation,
  buildMockAgentClarify,
  mikeClarifyOpener,
  parseClarifyAgentJson,
} from "./clarify";

describe("clarify", () => {
  it("detects confirm phrases", () => {
    expect(isScopeConfirmPhrase("確認開始建置")).toBe(true);
    expect(isScopeConfirmPhrase("開始做")).toBe(true);
    expect(isScopeConfirmPhrase("深色主題就好")).toBe(false);
  });

  it("asks idea-specific product questions without pitching frameworks", () => {
    const qs = buildClarifyQuestions("幫我做一個電商商品頁");
    expect(qs.length).toBeGreaterThanOrEqual(2);
    expect(qs.join(" ")).toMatch(/客製|購物|預設/);
    expect(qs.join(" ")).toMatch(/留存|操作|上線|商店/);
    expect(qs.join(" ")).not.toMatch(/React|Node\.js|TypeScript|Vite/);
    expect(mikeClarifyOpener("電商", qs)).toMatch(/確認開始建置/);
  });

  it("scope build lines are thick and outcome-oriented", () => {
    const scope = buildScopeFromConversation("幫我做作品集", []);
    expect(scope.build.join(" ")).toMatch(/介面|留存|首屏|作品/);
    expect(scope.build.length).toBeGreaterThanOrEqual(8);
    expect(scope.build.join(" ")).not.toMatch(/Vite \+ React|Express/);
  });

  it("mock agent clarify is idea-specific and multi-line", () => {
    const idea = "幫我做一個產品 Landing Page：有 hero 圖、三個賣點，以及可提交的 CTA 表單。";
    const r = buildMockAgentClarify(idea);
    expect(r.message).toMatch(/\n/);
    expect(r.message).toMatch(/Hero|賣點|CTA/);
    expect(r.message).toMatch(/確認開始建置/);
    expect(r.questions.length).toBeGreaterThanOrEqual(2);
  });

  it("folds customization notes into scope", () => {
    const scope = buildScopeFromConversation("幫我做作品集", ["深色主題", "不要登入"]);
    expect(scope.build.join(" ")).toMatch(/深色|補充/);
    expect(scope.skip.join(" ")).toMatch(/不要登入|登入/);
  });

  it("parses clarify.json with preamble and braces in message", () => {
    const raw = `Here you go:\n${JSON.stringify(
      {
        message: "你好 {world} — 確認開始建置",
        questions: ["a", "b"],
      },
      null,
      2
    )}\n`;
    const parsed = parseClarifyAgentJson(raw);
    expect(parsed?.message).toMatch(/確認開始建置/);
    expect(parsed?.questions?.length).toBe(2);
  });
});
