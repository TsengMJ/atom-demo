import { defaultStackScopeLines, resolveProductStack } from "./stack";
import { thickBuildLines, thickClarifyExtraQuestion, type QualityAbVariant } from "./quality-ab";

export type IdeaKind = "ecommerce" | "landing" | "portfolio" | "booking" | "game" | "generic";

export type ScopeSummary = {
  build: string[];
  skip: string[];
  title: string;
};

export function detectIdeaKind(idea: string): IdeaKind {
  const t = idea.toLowerCase();
  if (/(遊戲|小遊戲|game|play|投籃|籃球|射擊|跑酷|puzzle)/i.test(idea)) {
    return "game";
  }
  if (/(電商|商品|購物車|商店|ecommerce|shop|cart)/i.test(idea) || t.includes("ecommerce")) {
    return "ecommerce";
  }
  if (/(landing|落地|賣點|cta|hero)/i.test(idea)) {
    return "landing";
  }
  if (/(作品集|履歷|portfolio)/i.test(idea)) {
    return "portfolio";
  }
  if (/(預約|訂位|表單|聯絡|booking|form)/i.test(idea)) {
    return "booking";
  }
  return "generic";
}

/** User wants to leave clarify chat and start implement. */
export function isScopeConfirmPhrase(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (
    /確認以此為構想|確認開始建置|確認並建置|開始建置|開始做|就這樣|可以開始|沒問題.*開始|confirm\s*&?\s*build|confirm\s+start\s+build|looks good.*build/i.test(
      t
    )
  ) {
    return true;
  }
  if (/^(確認|開始|建置|ok\s*build|go|lgtm)$/i.test(t)) return true;
  return false;
}

/** Personalized clarifying questions — not a fixed Build/Skip checklist. */
export function buildClarifyQuestions(idea: string, abVariant: QualityAbVariant = "control"): string[] {
  const short = idea.trim().replace(/\s+/g, " ").slice(0, 48);
  const kind = detectIdeaKind(idea);
  const stack = resolveProductStack(idea);
  const q1 = `關於「${short}${idea.trim().length > 48 ? "…" : ""}」，有哪裡一定要客製（品牌色、文案、欄位、流程）？沒有就說「先用預設」。`;
  // Outcome-focused — do not pitch programming languages/frameworks to the user.
  const q2 = stack.userConstrained
    ? `你提到想用 ${stack.frontend}${stack.backend !== "none" ? `／${stack.backend}` : ""}——這樣對嗎？要改請直接說。`
    : "資料要能留存並在重新整理後還在嗎？還是這輪先做到畫面上能操作就好？";
  // Default: ask for shippable completeness (A/B showed thick scope helps most).
  // abVariant kept for API compat; scope depth is always on.
  void abVariant;
  const q3 = thickClarifyExtraQuestion(kind);
  return [q1, q2, q3];
}

export function mikeClarifyOpener(idea: string, questions: string[]): string {
  const lines = questions.map((q, i) => `${i + 1}. ${q}`).join("\n");
  return `我先讀過你的構想了。開始做之前想在對話裡跟你對齊——可以直接回覆客製細節，不必填表。\n\n${lines}\n\n對齊得差不多時，回「確認開始建置」我就開工；若要改方向，直接說即可。`;
}

/**
 * Mock-agent clarify payload: idea-specific copy with real newlines (not a flat canned dump).
 * Used when Cursor CLI is mocked so the demo still looks like an agent turn.
 */
export function buildMockAgentClarify(
  idea: string,
  abVariant: QualityAbVariant = "control"
): {
  message: string;
  questions: string[];
  draftBuild: string[];
  draftSkip: string[];
} {
  const kind = detectIdeaKind(idea);
  const clean = idea.trim().replace(/\s+/g, " ");
  const mentions = {
    hero: /hero|主視覺|封面|情境圖/i.test(idea),
    cta: /cta|表單|提交|報名|email/i.test(idea),
    points: /賣點|三個|特色|features/i.test(idea),
    cart: /購物車|加購|cart/i.test(idea),
    game: /遊戲|投籃|game/i.test(idea),
  };

  const understood: string[] = [];
  if (kind === "landing") {
    understood.push(mentions.hero ? "Hero 主視覺" : "Landing 單頁結構");
    if (mentions.points) understood.push("三個賣點區塊");
    if (mentions.cta) understood.push("可提交的 CTA／表單");
  } else if (kind === "ecommerce") {
    understood.push("商品展示與價格");
    if (mentions.cart) understood.push("加入購物車");
  } else if (kind === "game") {
    understood.push("可遊玩的互動小遊戲");
  } else if (kind === "portfolio") {
    understood.push("作品展示與簡介");
  } else if (kind === "booking") {
    understood.push("預約／表單流程");
  } else {
    understood.push(`「${clean.slice(0, 36)}${clean.length > 36 ? "…" : ""}」這類應用`);
  }

  const questions = buildClarifyQuestions(idea, abVariant).map((q, i) => {
    // Tie Q1 back to concrete idea fragments when present
    if (i === 0 && kind === "landing" && mentions.cta) {
      return "CTA 表單要收集哪些欄位？送出後只要成功提示，還是要把 email 留存下來？";
    }
    if (i === 0 && kind === "game") {
      return "玩法上有沒有一定要的規則或計分方式？沒有就說「你先定一版」。";
    }
    return q;
  });

  const draft = buildScopeFromConversation(idea, [], abVariant);
  const message = [
    `我理解你想做的是：`,
    ``,
    ...understood.map((u) => `- ${u}`),
    ``,
    `構想原文：「${clean.slice(0, 100)}${clean.length > 100 ? "…" : ""}」`,
    ``,
    `開工前想先對齊這幾點（直接在對話回覆即可）：`,
    ``,
    ...questions.map((q, i) => `${i + 1}. ${q}`),
    ``,
    `對齊得差不多時，回「確認開始建置」我就交給實現。若要改方向，直接說。`,
  ].join("\n");

  return {
    message,
    questions,
    draftBuild: draft.build,
    draftSkip: draft.skip,
  };
}

/** Merge idea + user clarification turns into a working scope for implement. */
export function buildScopeFromConversation(
  idea: string,
  clarifications: string[],
  abVariant: QualityAbVariant = "control"
): ScopeSummary {
  const title = idea.trim().slice(0, 40) || "Untitled app";
  const kind = detectIdeaKind(idea);
  const notes = clarifications.map((c) => c.trim()).filter(Boolean);

  const stack = resolveProductStack(idea, notes);
  const stackLines = defaultStackScopeLines(stack);

  const baseSkip: Record<IdeaKind, string[]> = {
    ecommerce: ["金流結帳", "完整賣家後台", "庫存同步 ERP"],
    landing: ["CMS／部落格", "多語系", "A/B 實驗平台"],
    portfolio: ["會員登入", "複雜權限"],
    booking: ["簡訊通知", "外部行事曆同步"],
    game: ["帳號登入", "即時多人對戰"],
    generic: ["帳號登入", "即時多人協作"],
  };

  // Thick Build is the default product surface (promoted from A/B `scope` arm).
  void abVariant;
  const build = [...stackLines, ...thickBuildLines(kind)];
  const skip = [...baseSkip[kind]];
  if (stack.backend === "none") {
    // User asked frontend-only — drop API insistence from build labels later if needed
    skip.push("另外架設資料服務");
  }

  for (const note of notes) {
    const lower = note.toLowerCase();
    if (/(不要|別做|先不做|skip|without)/i.test(note)) {
      const bit = note.replace(/^[^：:]*[：:]/, "").trim().slice(0, 40);
      if (bit) skip.push(bit);
    }
    if (/(要有|加上|需要|希望|想要|必須|include|add )/i.test(note)) {
      const bit = note.replace(/^[^：:]*[：:]/, "").trim().slice(0, 40);
      if (bit && bit.length >= 2) build.push(bit);
    }
    if (/(預設|default|沒有|都行|隨便)/i.test(lower)) {
      // keep base
    }
  }

  if (notes.length) {
    build.push(`使用者補充：${notes.map((n) => n.slice(0, 36)).join("；")}`.slice(0, 120));
  }

  return {
    title,
    build: unique(build).slice(0, 14),
    skip: unique(skip).slice(0, 8),
  };
}

function unique(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const i of items) {
    const k = i.trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
  }
  return out;
}

export function parseClarifyAgentJson(raw: string): {
  message?: string;
  questions?: string[];
  draftBuild?: string[];
  draftSkip?: string[];
} | null {
  const text = (raw || "").trim();
  if (!text) return null;

  const tryParse = (s: string) => {
    try {
      return JSON.parse(s) as {
        message?: string;
        questions?: string[];
        draftBuild?: string[];
        draftSkip?: string[];
      };
    } catch {
      return null;
    }
  };

  // Prefer whole-file JSON (avoids greedy \{[\s\S]*\} eating trailing junk into invalid JSON)
  const direct = tryParse(text);
  if (direct && (direct.message || direct.questions)) return direct;

  const start = text.indexOf("{");
  if (start < 0) return null;
  // Brace-balanced slice from first {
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
  if (end > start) {
    const sliced = tryParse(text.slice(start, end + 1));
    if (sliced) return sliced;
  }
  return null;
}
