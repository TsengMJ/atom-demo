import fs from "node:fs";
import path from "node:path";
import { config } from "./config";
import { HOME_SHOWCASE_SLOTS } from "./home-showcase";

export type MediaKind = "ecommerce" | "landing" | "portfolio" | "booking" | "todo" | "game" | "app";

export type MediaSlot = {
  filename: string;
  role: "hero" | "product" | "work" | "fleet" | "atmosphere" | "video";
  mediaType: "image" | "video";
  /** Stock URL when available; omit for code-only slots. */
  url?: string;
  required: boolean;
  label: string;
};

export type MediaPlan = {
  kind: MediaKind;
  slots: MediaSlot[];
};

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

/** Extra stills beyond home showcase posters — free stock. */
const STOCK_STILLS: Record<"ecommerce" | "landing" | "portfolio" | "booking", string[]> = {
  ecommerce: [
    "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1592899677977-9c10ca588bbd?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?auto=format&fit=crop&w=1200&q=80",
  ],
  landing: [
    "https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=1200&q=80",
  ],
  portfolio: [
    "https://images.unsplash.com/photo-1545235617-9465d2a55698?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1581291518633-83b4ebd1d83b?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1558655146-d09347e92766?auto=format&fit=crop&w=1200&q=80",
  ],
  booking: [
    "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80",
  ],
};

export function detectMediaKind(idea: string): MediaKind {
  const t = (idea || "").toLowerCase();
  if (/電商|商品|購物|store|shop|ecommerce|cart|3c/.test(t)) return "ecommerce";
  if (/landing|落地|宣傳|cta|行銷頁|車商|賣車|dealer/.test(t)) return "landing";
  if (/作品集|portfolio|履歷/.test(t)) return "portfolio";
  if (/預約|訂位|booking|contact form|餐廳/.test(t) && !/遊戲|game/.test(t)) return "booking";
  if (/表單/.test(t) && !/遊戲|game|投籃|打球/.test(t)) return "booking";
  if (/待辦|todo|任務列表|checklist/.test(t)) return "todo";
  if (/遊戲|小遊戲|game|play|投籃|籃球|射擊|跑酷|puzzle|打磚|消消|飛機/.test(t)) return "game";
  return "app";
}

function showcaseFor(kind: MediaKind) {
  if (kind === "ecommerce" || kind === "landing" || kind === "portfolio" || kind === "booking") {
    return HOME_SHOWCASE_SLOTS.find((s) => s.id === kind);
  }
  return undefined;
}

export function buildMediaPlan(idea: string): MediaPlan {
  const kind = detectMediaKind(idea);
  const show = showcaseFor(kind);
  const slots: MediaSlot[] = [];

  if (kind === "ecommerce") {
    const stills = STOCK_STILLS.ecommerce;
    slots.push({
      filename: "hero.jpg",
      role: "hero",
      mediaType: "image",
      url: show?.poster || stills[0],
      required: true,
      label: "product hero",
    });
    stills.forEach((url, i) => {
      slots.push({
        filename: `product-${i + 1}.jpg`,
        role: "product",
        mediaType: "image",
        url,
        required: true,
        label: `product shot ${i + 1}`,
      });
    });
  } else if (kind === "landing") {
    const stills = STOCK_STILLS.landing;
    slots.push({
      filename: "hero.jpg",
      role: "hero",
      mediaType: "image",
      url: show?.poster || stills[0],
      required: true,
      label: "landing hero still / poster",
    });
    stills.forEach((url, i) => {
      slots.push({
        filename: `fleet-${i + 1}.jpg`,
        role: "fleet",
        mediaType: "image",
        url,
        required: true,
        label: `fleet / service visual ${i + 1}`,
      });
    });
    if (show?.video) {
      slots.push({
        filename: "hero.mp4",
        role: "video",
        mediaType: "video",
        url: show.video,
        required: true,
        label: "hero loop video",
      });
    }
  } else if (kind === "portfolio") {
    const stills = STOCK_STILLS.portfolio;
    slots.push({
      filename: "hero.jpg",
      role: "hero",
      mediaType: "image",
      url: show?.poster || stills[0],
      required: true,
      label: "cover / hero",
    });
    stills.forEach((url, i) => {
      slots.push({
        filename: `work-${i + 1}.jpg`,
        role: "work",
        mediaType: "image",
        url,
        required: true,
        label: `work thumbnail ${i + 1}`,
      });
    });
  } else if (kind === "booking") {
    const stills = STOCK_STILLS.booking;
    slots.push({
      filename: "hero.jpg",
      role: "atmosphere",
      mediaType: "image",
      url: show?.poster || stills[0],
      required: true,
      label: "restaurant atmosphere",
    });
    if (show?.video) {
      slots.push({
        filename: "hero.mp4",
        role: "video",
        mediaType: "video",
        url: show.video,
        required: true,
        label: "atmosphere loop video",
      });
    }
  } else {
    slots.push({
      filename: "hero.svg",
      role: "hero",
      mediaType: "image",
      required: false,
      label: "generated hero svg",
    });
  }

  return { kind, slots };
}

function svgPlaceholder(label: string, kind: MediaKind): string {
  const tones: Record<string, [string, string]> = {
    ecommerce: ["#0f172a", "#38bdf8"],
    landing: ["#1c1917", "#f59e0b"],
    portfolio: ["#111827", "#a78bfa"],
    booking: ["#292524", "#fbbf24"],
    todo: ["#0f172a", "#94a3b8"],
    game: ["#14532d", "#4ade80"],
    app: ["#18181b", "#e4e4e7"],
  };
  const [bg, accent] = tones[kind] || tones.app;
  const safe = label.replace(/[<>&]/g, "").slice(0, 48);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0.85"/>
    </linearGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#g)"/>
  <circle cx="1280" cy="220" r="180" fill="${accent}" opacity="0.25"/>
  <text x="80" y="820" fill="#fff" font-family="system-ui,sans-serif" font-size="42" font-weight="600">${safe}</text>
</svg>
`;
}

async function downloadToFile(url: string, outPath: string, maxBytes: number): Promise<boolean> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "*/*" },
      signal: AbortSignal.timeout(45_000),
      redirect: "follow",
    });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < 64 || buf.byteLength > maxBytes) return false;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    return true;
  } catch {
    return false;
  }
}

function writeSvgFallback(outPath: string, label: string, kind: MediaKind) {
  const svgPath = outPath.replace(/\.(png|jpe?g|webp)$/i, ".svg");
  fs.mkdirSync(path.dirname(svgPath), { recursive: true });
  fs.writeFileSync(svgPath, svgPlaceholder(label, kind), "utf8");
  return svgPath;
}

export type MaterializeResult = {
  plan: MediaPlan;
  files: { filename: string; path: string; source: "web" | "code"; mediaType: "image" | "video" }[];
  missingRequired: string[];
};

/** Fetch stock media into assets/; SVG/code fallback for images; skip video if download fails. */
export async function materializeMediaPlan(
  workspacePath: string,
  idea: string,
  opts?: { onLog?: (line: string) => void }
): Promise<MaterializeResult> {
  const plan = buildMediaPlan(idea);
  const assetsDir = path.join(workspacePath, "assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  const files: MaterializeResult["files"] = [];
  const missingRequired: string[] = [];

  for (const slot of plan.slots) {
    const dest = path.join(assetsDir, slot.filename);
    const already = fs.existsSync(dest) && fs.statSync(dest).size > 200;
    if (already) {
      files.push({
        filename: slot.filename,
        path: dest,
        source: "web",
        mediaType: slot.mediaType,
      });
      continue;
    }

    let ok = false;
    if (slot.url && !config.mockMedia) {
      const max = slot.mediaType === "video" ? 40_000_000 : 8_000_000;
      opts?.onLog?.(`下載素材 ${slot.filename}…`);
      ok = await downloadToFile(slot.url, dest, max);
    } else if (config.mockMedia) {
      opts?.onLog?.(`mock media：略過下載 ${slot.filename}`);
    }

    if (ok) {
      files.push({ filename: slot.filename, path: dest, source: "web", mediaType: slot.mediaType });
      continue;
    }

    if (slot.mediaType === "image") {
      const svgPath = writeSvgFallback(dest, slot.label || slot.filename, plan.kind);
      const filename = path.basename(svgPath);
      files.push({ filename, path: svgPath, source: "code", mediaType: "image" });
      opts?.onLog?.(`素材改用 SVG：${filename}`);
      continue;
    }

    if (slot.required) missingRequired.push(slot.filename);
    opts?.onLog?.(`略過影片 ${slot.filename}（下載失敗）`);
  }

  const manifest = {
    kind: plan.kind,
    generatedAt: new Date().toISOString(),
    provider: "web_or_code",
    slots: plan.slots,
    files: files.map((f) => ({ filename: f.filename, source: f.source, mediaType: f.mediaType })),
    missingRequired,
  };
  fs.writeFileSync(path.join(assetsDir, "MEDIA_PLAN.json"), JSON.stringify(manifest, null, 2), "utf8");

  // Mirror into Vite public/ only (not dist/) — writing dist here fights the live-preview watcher/build loop.
  const publicAssets = path.join(workspacePath, "frontend", "public", "assets");
  if (fs.existsSync(path.join(workspacePath, "frontend"))) {
    fs.mkdirSync(publicAssets, { recursive: true });
    for (const f of files) {
      try {
        fs.copyFileSync(f.path, path.join(publicAssets, f.filename));
      } catch {
        /* ignore */
      }
    }
  }

  return { plan, files, missingRequired };
}

export function mediaPlanPromptBlock(plan: MediaPlan, files: MaterializeResult["files"]): string {
  const list = files.map((f) => `- ${f.filename} (${f.mediaType}, ${f.source})`).join("\n");
  const video = files.find((f) => f.mediaType === "video");
  const heroStill =
    files.find((f) => /^hero\.(jpg|png|svg)$/i.test(f.filename))?.filename ||
    files.find((f) => f.mediaType === "image")?.filename;
  return [
    `MEDIA PLAN (already in assets/ — MUST wire these into the UI; do not ignore):`,
    list || "- (none yet — create CSS/SVG/canvas visuals in code)",
    `Rules:`,
    `- Use ./assets/<filename> (or copy into frontend/public/assets). Do NOT invent alternate hero filenames that leave these unused.`,
    `- Do NOT use emoji or flat color blocks as the only product/hero visual when image files exist.`,
    `- Do NOT call Higgsfield / paid image APIs. If you need more media: fetch free stock into assets/ OR invent CSS/SVG/canvas.`,
    video
      ? `- Hero media: use <video src="./assets/${video.filename}" muted loop playsInline autoPlay> with poster ./assets/${heroStill || "hero.jpg"}.`
      : `- Hero media: <img src="./assets/${heroStill || "hero.jpg"}"> (or SVG).`,
    plan.kind === "portfolio"
      ? `- Work cards MUST use work-1.jpg / work-2.jpg / work-3.jpg (or .svg fallbacks) as thumbnails — not empty placeholders.`
      : "",
    plan.kind === "ecommerce"
      ? `- Product gallery MUST use product-*.jpg (or .svg fallbacks) for the main SKU imagery.`
      : "",
    plan.kind === "landing"
      ? `- Fleet / service visuals: use fleet-*.jpg; keep hero video if present.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}
