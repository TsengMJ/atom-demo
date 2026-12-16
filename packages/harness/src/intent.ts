export type IdeaIntentResult = {
  result: "non_idea" | "ambiguous" | "idea";
  reason: string;
  replyPersona: "mike" | "alex";
  replyBody: string;
};

const GREETING =
  /^(你好|您好|嗨|哈囉|hi|hello|hey|yo)([\s！!。.・…]*|$)/i;
const CAPABILITY =
  /(你可以做什麼|你能做什麼|有什麼功能|how can you help|what can you do|\bhelp\b)/i;
const BUILD_VERB = /(做一個|幫我做|幫我實現|實現|打造|建立|做個|build|create|make)/i;
const PRODUCT =
  /(頁|網站|應用|app|商店|電商|商品|落地|landing|作品集|portfolio|預約|訂位|表單|booking|todo|待辦)/i;
const ITERATE = /(加上|改成|新增|優化|修正|匯出|add |fix |export )/i;

export function classifyIdeaIntent(input: {
  text: string;
  hasIdea: boolean;
  status?: string;
  /** True when a prior user message is still awaiting ambiguous confirmation */
  hasPendingAmbiguous?: boolean;
}): IdeaIntentResult {
  const text = input.text.trim();
  const lower = text.toLowerCase();
  // awaiting_confirm is clarify-in-chat — do not treat as busy (user must be able to customize)
  const busy = ["running", "queued"].includes(input.status || "");

  if (!text) {
    return {
      result: "non_idea",
      reason: "empty_or_too_short",
      replyPersona: "mike",
      replyBody: "再多說一點也可以。你可以點下方建議，或描述想做的應用。",
    };
  }

  // Single-char confirms (好／是) must be handled before length heuristics
  if (input.hasPendingAmbiguous) {
    const confirmLike =
      text === "是" ||
      text === "好" ||
      text === "確認" ||
      text === "開始做" ||
      text === "是，開始做" ||
      text.includes("確認以此為構想");
    if (confirmLike) {
      return {
        result: "idea",
        reason: "explicit_confirm",
        replyPersona: "mike",
        replyBody: "",
      };
    }
  }

  if (GREETING.test(text) && text.length < 24 && !BUILD_VERB.test(text)) {
    return {
      result: "non_idea",
      reason: "greeting",
      replyPersona: "mike",
      replyBody:
        "你好，我是 Mike。跟我們說你想做什麼應用，或點一個建議範例開始。Alex 會在你確認範圍後動手實現。",
    };
  }

  if (CAPABILITY.test(text) && !BUILD_VERB.test(text)) {
    return {
      result: "non_idea",
      reason: "capability_ask",
      replyPersona: "alex",
      replyBody:
        "我可以幫你把一句話構想做成可互動的網頁預覽（含拆解確認）。試試：電商頁、Landing、作品集或預約表單。",
    };
  }

  if (/^(嗯|測試|ok|okay|哈哈|嗯嗯)$/i.test(text)) {
    return {
      result: "non_idea",
      reason: "filler",
      replyPersona: "mike",
      replyBody: "收到。若要開始建置，請用一句話描述成品，或點選建議範例。",
    };
  }

  if (busy && !input.hasPendingAmbiguous) {
    // Avoid accidental new idea while a run is open unless it's a clear iterate with substance
    if (!(ITERATE.test(text) && text.length >= 8 && (PRODUCT.test(text) || BUILD_VERB.test(text)))) {
      return {
        result: "non_idea",
        reason: "busy_chat",
        replyPersona: "alex",
        replyBody: "目前有流程進行中。若要追加變更，請說清楚要「加上／改成」什麼；或先 Cancel 再重提構想。",
      };
    }
  }

  if (input.hasIdea && ITERATE.test(text) && text.length >= 8 && (PRODUCT.test(text) || /到期|提醒|匯出|深色|mobile|排版|json/i.test(text))) {
    return {
      result: "idea",
      reason: "iterate_change_request",
      replyPersona: "mike",
      replyBody: "",
    };
  }

  if (input.hasIdea && !BUILD_VERB.test(text) && !ITERATE.test(text) && /\?|？|嗎|呢/.test(text)) {
    return {
      result: "non_idea",
      reason: "question_with_existing_idea",
      replyPersona: "alex",
      replyBody: "目前專案已有構想。若要改功能，直接說「加上…／改成…」；若只是閒聊，也可以繼續問我。",
    };
  }

  if ((BUILD_VERB.test(text) && PRODUCT.test(text)) || (BUILD_VERB.test(text) && text.length >= 16)) {
    return {
      result: "idea",
      reason: "build_request",
      replyPersona: "mike",
      replyBody: "",
    };
  }

  if (PRODUCT.test(lower) && text.length < 12 && !BUILD_VERB.test(text)) {
    return {
      result: "ambiguous",
      reason: "noun_without_action",
      replyPersona: "mike",
      replyBody: `你是想做「${text}」相關的應用嗎？回覆「是，開始做」或寫完整一點（例如：幫我做一個電商商品頁）。`,
    };
  }

  if (text.length >= 20 && PRODUCT.test(text)) {
    return {
      result: "idea",
      reason: "substantial_product_request",
      replyPersona: "mike",
      replyBody: "",
    };
  }

  return {
    result: "ambiguous",
    reason: "low_confidence",
    replyPersona: "mike",
    replyBody:
      "這句我還抓不準是閒聊還是要做產品。若要建置，用一句話描述成品（或點上方建議）；確認的話也可以直接回「確認以此為構想」。",
  };
}
