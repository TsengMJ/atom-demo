import { describe, expect, it } from "vitest";
import { classifyIdeaIntent } from "./intent";

describe("classifyIdeaIntent", () => {
  it("greeting → non_idea", () => {
    const r = classifyIdeaIntent({ text: "你好", hasIdea: false });
    expect(r.result).toBe("non_idea");
    expect(r.replyPersona).toMatch(/mike|alex/);
    expect(r.replyBody.length).toBeGreaterThan(0);
  });

  it("full ecommerce starter → idea", () => {
    const r = classifyIdeaIntent({
      text: "幫我做一個電商商品頁，要有商品圖、價格，以及加入購物車。",
      hasIdea: false,
    });
    expect(r.result).toBe("idea");
  });

  it("short filler → non_idea", () => {
    const r = classifyIdeaIntent({ text: "嗯", hasIdea: false });
    expect(r.result).toBe("non_idea");
  });

  it("product noun alone → ambiguous", () => {
    const r = classifyIdeaIntent({ text: "電商", hasIdea: false });
    expect(r.result).toBe("ambiguous");
    expect(r.replyBody.length).toBeGreaterThan(0);
    expect(r.replyBody).toMatch(/想做|完整|確認|範例/);
  });

  it("bare 好 without pending ambiguous → non_idea", () => {
    const r = classifyIdeaIntent({ text: "好", hasIdea: false, hasPendingAmbiguous: false });
    expect(r.result).not.toBe("idea");
  });

  it("好 with pending ambiguous → idea confirm", () => {
    const r = classifyIdeaIntent({ text: "好", hasIdea: false, hasPendingAmbiguous: true });
    expect(r.result).toBe("idea");
    expect(r.reason).toBe("explicit_confirm");
  });
});
