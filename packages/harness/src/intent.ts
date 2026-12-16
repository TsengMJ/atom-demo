export type IdeaIntentResult = {
  result: "non_idea" | "ambiguous" | "idea";
  reason: string;
  replyPersona: "mike" | "alex";
  replyBody: string;
};

export type IdeaIntentInput = {
  text: string;
  hasIdea: boolean;
  status?: string;
  /** True when a prior user message is still awaiting ambiguous confirmation */
  hasPendingAmbiguous?: boolean;
};

/**
 * Structural fast-path only — no product/verb vocabulary (avoids 简繁 script traps).
 * Returns null when the agent should decide.
 */
export function classifyIdeaIntentFast(input: IdeaIntentInput): IdeaIntentResult | null {
  const text = input.text.trim();

  if (!text) {
    return {
      result: "non_idea",
      reason: "empty_or_too_short",
      replyPersona: "mike",
      replyBody: "再多說一點也可以。你可以點下方建議，或描述想做的應用。",
    };
  }

  if (input.hasPendingAmbiguous) {
    const confirmLike =
      text === "是" ||
      text === "好" ||
      text === "確認" ||
      text === "开始做" ||
      text === "開始做" ||
      text === "是，开始做" ||
      text === "是，開始做" ||
      text.includes("確認以此為構想") ||
      text.includes("确认以此为构想");
    if (confirmLike) {
      return {
        result: "idea",
        reason: "explicit_confirm",
        replyPersona: "mike",
        replyBody: "",
      };
    }
  }

  // Ultra-short social / filler — no product noun lists
  if (/^(你好|您好|嗨|哈囉|hi|hello|hey|yo)([\s！!。.・…]*)$/i.test(text)) {
    return {
      result: "non_idea",
      reason: "greeting",
      replyPersona: "mike",
      replyBody:
        "你好，我是 Mike。跟我們說你想做什麼應用，或點一個建議範例開始。Alex 會在你確認範圍後動手實現。",
    };
  }

  if (/^(嗯|測試|测试|ok|okay|哈哈|嗯嗯)$/i.test(text)) {
    return {
      result: "non_idea",
      reason: "filler",
      replyPersona: "mike",
      replyBody: "收到。若要開始建置，請用一句話描述成品，或點選建議範例。",
    };
  }

  // Bare acknowledgements without a pending ambiguous confirm are not build requests
  if (!input.hasPendingAmbiguous && /^(好|是|行|可以|ok)$/i.test(text)) {
    return {
      result: "non_idea",
      reason: "bare_ack",
      replyPersona: "mike",
      replyBody: "收到。若要開始建置，請用一句話描述成品，或點選建議範例。",
    };
  }

  if (
    /^(你可以做什麼|你能做什麼|有什麼功能|你可以做什么|你能做什么|有什么功能|how can you help|what can you do|\bhelp\b)([\s？?！!。.]*)$/i.test(
      text
    )
  ) {
    return {
      result: "non_idea",
      reason: "capability_ask",
      replyPersona: "alex",
      replyBody:
        "我可以幫你把一句話構想做成可互動的網頁預覽（含拆解確認）。試試：電商頁、Landing、作品集或預約表單。",
    };
  }

  return null;
}

/**
 * Mock-agent intent when Cursor is mocked: prefer `idea` for substantive text so
 * clarify can ask once more — never gate on Traditional-only verb/product regex.
 */
export function buildMockAgentIntent(input: IdeaIntentInput): IdeaIntentResult {
  const fast = classifyIdeaIntentFast(input);
  if (fast) return fast;

  const text = input.text.trim();
  const busy = ["running", "queued"].includes(input.status || "");

  if (busy && !input.hasPendingAmbiguous) {
    const looksLikeChange = text.length >= 8;
    if (!looksLikeChange) {
      return {
        result: "non_idea",
        reason: "busy_chat",
        replyPersona: "alex",
        replyBody: "目前有流程進行中。若要追加變更，請說清楚要改什麼；或先 Cancel 再重提構想。",
      };
    }
  }

  // Single short token with no sentence shape → ask once whether they want to build
  if (text.length < 8 && !/[\s，。,.!！？?]/.test(text)) {
    return {
      result: "ambiguous",
      reason: "too_short_for_confidence",
      replyPersona: "mike",
      replyBody: `你是想做「${text}」相關的應用嗎？回覆「是，開始做」或寫完整一點（例如：幫我做一個電商商品頁）。`,
    };
  }

  // Substantive message → treat as idea; Mike clarify will ask follow-ups
  return {
    result: "idea",
    reason: input.hasIdea ? "iterate_or_new_from_agent" : "agent_build_request",
    replyPersona: "mike",
    replyBody: "",
  };
}

/** @deprecated Prefer classifyIdeaIntentFast + agent. Kept for tests / sync callers. */
export function classifyIdeaIntent(input: IdeaIntentInput): IdeaIntentResult {
  return buildMockAgentIntent(input);
}

export function intentAgentPrompt(input: IdeaIntentInput): string {
  return `You are Mike classifying one Relay chat message before any build starts.

User message:
"""
${input.text.trim()}
"""

Context:
- projectAlreadyHasIdea: ${input.hasIdea}
- projectStatus: ${input.status || "draft"}
- hasPendingAmbiguousConfirm: ${Boolean(input.hasPendingAmbiguous)}

Write UTF-8 file intent.json with ONE JSON object:
{
  "result": "idea" | "ambiguous" | "non_idea",
  "reason": "short_snake_case_reason",
  "replyPersona": "mike" | "alex",
  "replyBody": "Traditional Chinese guide when result is non_idea or ambiguous; empty string when idea"
}

Rules:
- Judge meaning, NOT script/orthography. Simplified Chinese, Traditional Chinese, English, and mixed are equal.
- idea: they want to build or change a product/app/page/site (or confirm a pending ambiguous idea). Prefer idea when it looks like a product request — clarify will ask details next.
- ambiguous: cannot tell if they want a product at all (e.g. a lone noun). Ask whether to treat it as the idea.
- non_idea: greeting, capability question, filler, or clearly not a build request.
- replyBody must be non-empty for non_idea and ambiguous; empty for idea.
Do not implement anything. Only write intent.json.`;
}

export function parseIntentAgentJson(raw: string): IdeaIntentResult | null {
  const text = (raw || "").trim();
  if (!text) return null;

  const tryParse = (s: string) => {
    try {
      return JSON.parse(s) as Partial<IdeaIntentResult>;
    } catch {
      return null;
    }
  };

  let parsed = tryParse(text);
  if (!parsed) {
    const start = text.indexOf("{");
    if (start < 0) return null;
    let depth = 0;
    let end = -1;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end > start) parsed = tryParse(text.slice(start, end + 1));
  }
  if (!parsed) return null;

  const result = parsed.result;
  if (result !== "idea" && result !== "ambiguous" && result !== "non_idea") return null;

  const replyPersona = parsed.replyPersona === "alex" ? "alex" : "mike";
  let replyBody = typeof parsed.replyBody === "string" ? parsed.replyBody : "";
  if (result !== "idea" && !replyBody.trim()) {
    replyBody =
      result === "ambiguous"
        ? "這句我還抓不準是閒聊還是要做產品。若要建置，用一句話描述成品；確認的話也可以直接回「確認以此為構想」。"
        : "收到。若要開始建置，請用一句話描述成品，或點選建議範例。";
  }

  return {
    result,
    reason: typeof parsed.reason === "string" && parsed.reason.trim() ? parsed.reason.trim() : "agent",
    replyPersona,
    replyBody: result === "idea" ? "" : replyBody,
  };
}
