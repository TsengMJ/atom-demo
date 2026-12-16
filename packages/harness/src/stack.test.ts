import { describe, expect, it } from "vitest";
import { resolveProductStack, stackPolicyForPrompt, defaultStackScopeLines } from "./stack";

describe("stack defaults", () => {
  it("defaults to React + Node.js when unspecified", () => {
    const s = resolveProductStack("幫我做一個預約系統");
    expect(s.frontend).toBe("React");
    expect(s.backend).toBe("Node.js");
    expect(s.userConstrained).toBe(false);
    expect(defaultStackScopeLines(s).join(" ")).toMatch(/介面|留存/);
    expect(defaultStackScopeLines(s).join(" ")).not.toMatch(/Vite \+|Express/);
  });

  it("respects Vue + Python constraints", () => {
    const s = resolveProductStack("用 Vue 前端和 FastAPI 後端做儀表板");
    expect(s.frontend).toBe("Vue");
    expect(s.backend).toBe("Python");
    expect(s.userConstrained).toBe(true);
  });

  it("detects frontend-only", () => {
    const s = resolveProductStack("只要前端，不要後端的展示頁");
    expect(s.backend).toBe("none");
    expect(s.userConstrained).toBe(true);
  });

  it("prompt policy keeps internal defaults but forbids lecturing users about frameworks", () => {
    const p = stackPolicyForPrompt("做一個商店");
    expect(p).toMatch(/USER-FACING CHAT VOICE/);
    expect(p).toMatch(/Internal default/);
    expect(p).toMatch(/React/);
    expect(p).toMatch(/Node/);
  });
});
