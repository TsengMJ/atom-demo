import { describe, expect, it } from "vitest";
import {
  buildMockAgentIntent,
  classifyIdeaIntentFast,
  parseIntentAgentJson,
} from "./intent";

describe("classifyIdeaIntentFast", () => {
  it("greeting → non_idea", () => {
    const r = classifyIdeaIntentFast({ text: "你好", hasIdea: false });
    expect(r?.result).toBe("non_idea");
    expect(r?.replyBody.length).toBeGreaterThan(0);
  });

  it("filler → non_idea", () => {
    const r = classifyIdeaIntentFast({ text: "嗯", hasIdea: false });
    expect(r?.result).toBe("non_idea");
  });

  it("好 with pending ambiguous → idea confirm", () => {
    const r = classifyIdeaIntentFast({ text: "好", hasIdea: false, hasPendingAmbiguous: true });
    expect(r?.result).toBe("idea");
    expect(r?.reason).toBe("explicit_confirm");
  });

  it("bare 好 without pending → non_idea", () => {
    const r = classifyIdeaIntentFast({ text: "好", hasIdea: false, hasPendingAmbiguous: false });
    expect(r?.result).toBe("non_idea");
  });

  it("build request → null (agent decides, not regex)", () => {
    const r = classifyIdeaIntentFast({
      text: "幫我做一個電商商品頁，要有商品圖、價格，以及加入購物車。",
      hasIdea: false,
    });
    expect(r).toBeNull();
  });
});

describe("buildMockAgentIntent", () => {
  it("Traditional ecommerce starter → idea", () => {
    const r = buildMockAgentIntent({
      text: "幫我做一個電商商品頁，要有商品圖、價格，以及加入購物車。",
      hasIdea: false,
    });
    expect(r.result).toBe("idea");
  });

  it("Simplified Chinese build request → idea (no 简繁 regex trap)", () => {
    const r = buildMockAgentIntent({
      text: "做一个简单的待办清单网页，有新增和完成任务功能",
      hasIdea: false,
    });
    expect(r.result).toBe("idea");
  });

  it("short product noun → ambiguous", () => {
    const r = buildMockAgentIntent({ text: "電商", hasIdea: false });
    expect(r.result).toBe("ambiguous");
    expect(r.replyBody.length).toBeGreaterThan(0);
  });

  it("simplified short noun → ambiguous", () => {
    const r = buildMockAgentIntent({ text: "电商", hasIdea: false });
    expect(r.result).toBe("ambiguous");
  });
});

describe("parseIntentAgentJson", () => {
  it("parses agent intent payload", () => {
    const r = parseIntentAgentJson(
      JSON.stringify({
        result: "idea",
        reason: "clear_build",
        replyPersona: "mike",
        replyBody: "",
      })
    );
    expect(r?.result).toBe("idea");
    expect(r?.reason).toBe("clear_build");
  });

  it("fills replyBody when ambiguous omits it", () => {
    const r = parseIntentAgentJson('{"result":"ambiguous","reason":"vague"}');
    expect(r?.result).toBe("ambiguous");
    expect(r?.replyBody.length).toBeGreaterThan(0);
  });
});
