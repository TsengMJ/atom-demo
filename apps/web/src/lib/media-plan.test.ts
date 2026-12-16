import { describe, expect, it } from "vitest";
import { buildMediaPlan, detectMediaKind, mediaPlanPromptBlock } from "./media-plan";

describe("media-plan", () => {
  it("detects starter kinds", () => {
    expect(detectMediaKind("幫我做一個 3C 產品電商頁")).toBe("ecommerce");
    expect(detectMediaKind("賣車／車商服務 Landing Page")).toBe("landing");
    expect(detectMediaKind("個人作品集網站")).toBe("portfolio");
    expect(detectMediaKind("餐廳預約訂位表單")).toBe("booking");
  });

  it("builds required slots including video for landing/booking", () => {
    const landing = buildMediaPlan("車商 Landing hero CTA");
    expect(landing.kind).toBe("landing");
    expect(landing.slots.some((s) => s.filename === "hero.mp4")).toBe(true);
    expect(landing.slots.filter((s) => s.mediaType === "image").length).toBeGreaterThanOrEqual(3);

    const ecom = buildMediaPlan("3C 電商商品圖購物車");
    expect(ecom.slots.some((s) => s.filename.startsWith("product-"))).toBe(true);
    expect(ecom.slots.some((s) => s.mediaType === "video")).toBe(false);

    const port = buildMediaPlan("個人作品集");
    expect(port.slots.some((s) => s.filename.startsWith("work-"))).toBe(true);
  });

  it("prompt block forbids Higgsfield and lists files", () => {
    const plan = buildMediaPlan("車商 Landing");
    const block = mediaPlanPromptBlock(plan, [
      { filename: "hero.jpg", path: "/x/hero.jpg", source: "web", mediaType: "image" },
      { filename: "hero.mp4", path: "/x/hero.mp4", source: "web", mediaType: "video" },
    ]);
    expect(block).toMatch(/MEDIA PLAN/);
    expect(block).toMatch(/hero\.mp4/);
    expect(block).toMatch(/Higgsfield/);
    expect(block).toMatch(/<video/);
  });
});
