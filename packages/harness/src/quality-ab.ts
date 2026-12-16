/** A/B variants for "feels ready to ship" product quality experiments. */

export const QUALITY_AB_VARIANTS = ["control", "gate", "scope", "scaffold", "process"] as const;
export type QualityAbVariant = (typeof QUALITY_AB_VARIANTS)[number];

export function parseQualityAbVariant(raw: unknown): QualityAbVariant {
  const v = String(raw || "")
    .trim()
    .toLowerCase();
  if ((QUALITY_AB_VARIANTS as readonly string[]).includes(v)) return v as QualityAbVariant;
  return "control";
}

/** Default Build lists — shippable multi-section surface (promoted from A/B `scope`). */
export function thickBuildLines(kind: string): string[] {
  const common = [
    "品牌導向首屏（名稱主導＋一句價值主張＋主 CTA）",
    "清晰導覽或段落錨點",
    "至少三段內容區（賣點／服務／案例或證明）",
    "真實影像或影片區（不可只有純文字卡）",
    "主轉換流程＋成功／錯誤／空狀態",
    "關鍵資料可留存並重新整理後仍在",
    "頁尾與次要資訊",
    "響應式：桌面 Web 與手機 H5（~390px）皆可用，無橫向溢出／裁切",
  ];
  if (kind === "ecommerce") {
    return [
      ...common,
      "商品詳情層級（圖、價、規格／描述）",
      "購物車與訂單可再查看",
    ];
  }
  if (kind === "landing") {
    return [
      ...common,
      "社會證明或信任訊號（評價／數字／客戶名可簡化）",
      "諮詢／名單表單欄位完整且可後續查看",
    ];
  }
  if (kind === "portfolio") {
    return [
      ...common,
      "作品牆＋點開詳情",
      "作品資料可新增／修改",
    ];
  }
  if (kind === "booking") {
    return [
      ...common,
      "時段或聯絡欄位清楚",
      "預約紀錄可再查看",
    ];
  }
  if (kind === "game") {
    return [
      "可玩核心迴圈",
      "計分／回饋與重玩",
      "視覺與動效有產品感（非灰框 prototype）",
      "分數可留存（可先簡化）",
    ];
  }
  return common;
}

export function thickClarifyExtraQuestion(kind: string): string {
  if (kind === "landing") {
    return "這次要接近真實上線頁：除了 hero／賣點／表單，還要社會證明、細節區塊，或品牌色／字體偏好嗎？沒有就說「你定一版完整頁」。";
  }
  if (kind === "ecommerce") {
    return "商品頁要有詳情層級與圖庫密度嗎？還是單品＋購物車就好？希望整體更像真實商店還是極簡 MVP？";
  }
  if (kind === "portfolio") {
    return "作品牆之外要不要關於我／聯絡區、詳情動效？希望更像設計師正式站還是極簡列表？";
  }
  if (kind === "booking") {
    return "預約頁要有氛圍圖、店家介紹、時段選擇密度嗎？還是一張表單就好？";
  }
  return "這次要接近真實上線產品感（多區塊、狀態、影像），還是先極簡可操作就好？";
}

/** Default scope-depth guidance (always on — promoted from A/B `scope` arm). */
export function scopeDepthPromptBlock(): string {
  return [
    `SCOPE DEPTH: Treat scope.md Build lines as a minimum product surface, not a suggestion.`,
    `Ship every Build bullet as a visible UI/flow. Do not collapse into a single form or sparse card grid.`,
  ].join("\n");
}

/** Extra implement prompt lines per variant (agent-facing). */
export function qualityAbPromptBlock(variant: QualityAbVariant): string {
  // Scope depth is default for all arms (including control).
  const scopeDepth = scopeDepthPromptBlock();
  if (variant === "control" || variant === "scope") return scopeDepth;
  if (variant === "gate") {
    return [
      scopeDepth,
      `QUALITY GATE (variant=gate): Before finishing you MUST have:`,
      `- .relay/presentation-research.md with ≥2 references and ≥3 concrete presentation decisions`,
      `- Multi-section product UI (nav/anchors, hero, ≥3 content blocks, primary CTA/form, footer) — not a single card form`,
      `- Responsive Web + H5: usable at ~1280px and ~390px (no horizontal scroll, stacked columns, fluid media)`,
      `- Seeded assets/ files actually referenced in the UI`,
      `- Empty/success/error states for the main conversion flow`,
      `Relay will browser-QA Preview after build; fix any overflow/empty/error findings in a remediation turn.`,
      `If any are missing, fix them in this session before stopping.`,
    ].join("\n");
  }
  if (variant === "scaffold") {
    return [
      scopeDepth,
      `SCAFFOLD (variant=scaffold): Workspace may already contain a rich layout skeleton under frontend/ (+ preview.html).`,
      `Keep the information architecture and visual density. Replace copy/branding for THIS idea, wire real assets + API.`,
      `Do NOT simplify back into a white form-on-card demo.`,
    ].join("\n");
  }
  if (variant === "process") {
    return [
      scopeDepth,
      `PROCESS (variant=process) — two waves in one session (do not skip wave 1):`,
      `Wave 1 (majority of effort): presentation-research.md + polished root preview.html that already feels shippable (brand, media, multi-section, motion).`,
      `Wave 2: port that same quality into frontend/ + backend persistence. Prefer matching preview.html fidelity over inventing a thinner React UI.`,
      `You have an extended time budget — use it for polish, not early stop after a minimal form.`,
    ].join("\n");
  }
  return scopeDepth;
}

export type QualityScoreBreakdown = {
  research: number;
  structure: number;
  media: number;
  persistence: number;
  polish: number;
  total: number;
  notes: string[];
  passGate: boolean;
};

const GATE_PASS_TOTAL = 12; // max 20

/**
 * Heuristic scorer for workspace product quality (0–20).
 * Used by A/B reports and the gate treatment.
 */
export function scoreWorkspaceQuality(files: {
  researchMd?: string | null;
  previewHtml?: string | null;
  appTsx?: string | null;
  stylesCss?: string | null;
  assetFilenames?: string[];
  frontendSrcBlob?: string;
  backendSrcBlob?: string;
  hasFrontendDist?: boolean;
}): QualityScoreBreakdown {
  const notes: string[] = [];
  let research = 0;
  let structure = 0;
  let media = 0;
  let persistence = 0;
  let polish = 0;

  const researchMd = files.researchMd || "";
  if (researchMd.length > 200) {
    research += 1;
    notes.push("research: file present");
  }
  if (/https?:\/\//i.test(researchMd) || /參考|reference|amazon|shopify|notion|airbnb|stripe/i.test(researchMd)) {
    research += 1;
  }
  if (/decision|決策|將採用|layout|typography|motion|字體|動效/i.test(researchMd)) {
    research += 2;
  } else if (researchMd.length > 400) {
    research += 1;
  }
  if (/mobile|H5|響應|responsive|breakpoint|斷點|390|768/i.test(researchMd)) {
    research = Math.min(4, research + 1);
    notes.push("research: desktop vs mobile/H5 noted");
  }
  research = Math.min(4, research);

  const ui = `${files.previewHtml || ""}\n${files.appTsx || ""}\n${files.frontendSrcBlob || ""}`;
  const uiLen = ui.length;
  if (uiLen > 4000) structure += 1;
  if (uiLen > 9000) structure += 1;
  if (/nav|navbar|導覽|header/i.test(ui) && /footer|頁尾/i.test(ui)) structure += 1;
  if ((ui.match(/<section|role="region"|className=.*section/gi) || []).length >= 3 || (ui.match(/<section/gi) || []).length >= 3) {
    structure += 1;
  }
  if (/hero|主視覺|full-?bleed/i.test(ui)) structure += 1;
  if (/empty|成功|錯誤|error|success|loading|載入/i.test(ui)) structure += 1;
  structure = Math.min(5, structure);

  const assets = files.assetFilenames || [];
  const realAssets = assets.filter((f) => /\.(jpe?g|png|webp|gif|mp4|webm)$/i.test(f));
  if (realAssets.length >= 1) media += 1;
  if (realAssets.length >= 3) media += 1;
  if (/\.mp4|\.webm/i.test(assets.join(" "))) media += 1;
  const wired = realAssets.filter((f) => ui.includes(f) || ui.includes(f.replace(/\.[^.]+$/, "")));
  if (wired.length >= 1) media += 1;
  if (wired.length >= 2) media += 1;
  media = Math.min(4, media);

  const backend = files.backendSrcBlob || "";
  if (/express|listen\(|\/api\//i.test(backend)) persistence += 1;
  if (/writeFile|db\.json|sqlite|saveDb|fs\./i.test(backend)) persistence += 1;
  if (/apiFetch|getApiBase|\/backend/i.test(ui)) persistence += 1;
  if (files.hasFrontendDist) persistence += 1;
  persistence = Math.min(4, persistence);

  const css = `${files.stylesCss || ""}\n${ui}`;
  if (/@import|fonts\.google|font-family:\s*["'](?!Segoe|ui-sans|system|Arial|sans-serif)/i.test(css)) {
    polish += 1;
  }
  if (/@keyframes|animation:|transition:/i.test(css)) polish += 1;
  if (/linear-gradient|radial-gradient|backdrop-filter/i.test(css)) polish += 1;
  if (!/簡易.*Demo|骨架：請改成/i.test(ui)) polish += 1;
  // Responsive Web + H5 signal (viewport + breakpoint)
  if (/viewport.*width\s*=\s*device-width/i.test(ui) && /@media\s*\(/i.test(css)) {
    polish += 1;
    notes.push("responsive: viewport + @media");
  }
  polish = Math.min(3, polish);

  const total = research + structure + media + persistence + polish;
  return {
    research,
    structure,
    media,
    persistence,
    polish,
    total,
    notes,
    passGate: total >= GATE_PASS_TOTAL && research >= 2 && structure >= 3,
  };
}

export const QUALITY_GATE_PASS_TOTAL = GATE_PASS_TOTAL;
