/** Default product stack when the user does not constrain languages/frameworks. */

export const DEFAULT_FRONTEND = {
  id: "react" as const,
  label: "React" as string,
  detail: "Vite + React + TypeScript under frontend/",
};

export const DEFAULT_BACKEND = {
  id: "nodejs" as const,
  label: "Node.js" as string,
  detail: "Node.js HTTP API under backend/ (Express)",
};

export type DetectedStack = {
  frontend: string;
  backend: string;
  /** True when user text named a non-default frontend or backend. */
  userConstrained: boolean;
  notes: string[];
};

const FRONTEND_HINTS: { re: RegExp; label: string }[] = [
  { re: /\bvue\b|nuxt/i, label: "Vue" },
  { re: /\bsvelte\b|sveltekit/i, label: "Svelte" },
  { re: /\bangular\b/i, label: "Angular" },
  { re: /\bnext\.?js\b/i, label: "Next.js" },
  { re: /\breact\b/i, label: "React" },
  { re: /\bflutter\b/i, label: "Flutter" },
  { re: /\bswiftui\b|\bswift\b/i, label: "Swift" },
  { re: /\bkotlin\b|jetpack\s*compose/i, label: "Kotlin" },
  { re: /純\s*html|static\s*html|html\s*\+\s*css/i, label: "HTML" },
];

const BACKEND_HINTS: { re: RegExp; label: string }[] = [
  { re: /\bdjango\b|\bflask\b|\bfastapi\b|python/i, label: "Python" },
  { re: /\brails\b|\bruby\b/i, label: "Ruby" },
  { re: /\blaravel\b|\bphp\b/i, label: "PHP" },
  { re: /\bgo\b|\bgolang\b/i, label: "Go" },
  { re: /\bjava\b|\bspring\b/i, label: "Java" },
  { re: /\bdotnet\b|\bc#\b|asp\.net/i, label: ".NET" },
  { re: /\bnode\.?js\b|\bexpress\b|\bfastify\b|\bnest\.?js\b/i, label: "Node.js" },
  { re: /只要前端|frontend\s*only|no\s*backend|不[要需]後端/i, label: "none" },
];

/**
 * Resolve stack from idea + clarification notes.
 * Unspecified → React + Node.js.
 */
export function resolveProductStack(idea: string, clarifications: string[] = []): DetectedStack {
  const blob = [idea, ...clarifications].join("\n");
  const notes: string[] = [];

  let frontend: string = DEFAULT_FRONTEND.label;
  let backend: string = DEFAULT_BACKEND.label;
  let userConstrained = false;

  for (const h of FRONTEND_HINTS) {
    if (h.re.test(blob)) {
      frontend = h.label;
      if (h.label !== DEFAULT_FRONTEND.label) {
        userConstrained = true;
        notes.push(`frontend:${h.label}`);
      }
      break;
    }
  }

  for (const h of BACKEND_HINTS) {
    if (h.re.test(blob)) {
      backend = h.label;
      if (h.label !== DEFAULT_BACKEND.label) {
        userConstrained = true;
        notes.push(`backend:${h.label}`);
      }
      break;
    }
  }

  return { frontend, backend, userConstrained, notes };
}

/** Outcome-oriented scope lines for user-visible / scope.md Build lists (avoid framework name-dropping). */
export function defaultStackScopeLines(stack: DetectedStack = resolveProductStack("")): string[] {
  if (stack.userConstrained) {
    const fe = `介面：${stack.frontend}`;
    const be =
      stack.backend === "none" ? "本輪不做資料留存服務" : `資料留存：${stack.backend}`;
    return [fe, be];
  }
  const be =
    stack.backend === "none" ? "本輪先做到畫面上可操作" : "關鍵資料可留存並重新整理後仍在";
  return ["可互動的完整產品介面", be];
}

/** Agent-only implementation policy. Never paste framework names into user-facing chat. */
export function stackPolicyForPrompt(idea: string, clarifications: string[] = []): string {
  const stack = resolveProductStack(idea, clarifications);
  const voice =
    `USER-FACING CHAT VOICE: talk about product outcomes (可預覽、流程、資料留存、品牌呈現). Do NOT emphasize programming languages or frameworks (React, Vue, Node, Express, TypeScript, Vite, etc.) unless the user explicitly asked about tech.`;
  if (stack.userConstrained) {
    return [
      voice,
      `Internal stack constraint → frontend: ${stack.frontend}; backend: ${stack.backend}. Respect it when implementing.`,
      `Still ship a real product (UI + persistence when backend ≠ none), not a static demo shell.`,
    ].join("\n");
  }
  return [
    voice,
    `Internal default (do not lecture the user about this): implement with React (Vite+TS) under frontend/ and Node (Express) under backend/.`,
    `Ship a real product with UI talking to a persistence API. Do NOT ship HTML-only shells or localStorage-only as the final product unless the user asked for frontend-only.`,
  ].join("\n");
}
