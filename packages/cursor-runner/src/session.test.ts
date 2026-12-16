import { describe, expect, it } from "vitest";
import { extractSessionIdFromLine } from "./index";

describe("extractSessionIdFromLine", () => {
  it("parses stream-json init session_id", () => {
    const line = JSON.stringify({
      type: "system",
      subtype: "init",
      session_id: "8dc89dcb-7bf4-4457-b400-7cf79af9f03f",
    });
    expect(extractSessionIdFromLine(line)).toBe("8dc89dcb-7bf4-4457-b400-7cf79af9f03f");
  });

  it("returns null for non-json", () => {
    expect(extractSessionIdFromLine("hello")).toBeNull();
  });
});
