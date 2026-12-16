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

export function defaultStackScopeLines(stack: DetectedStack = resolveProductStack("")): string[] {
  const fe =
    stack.frontend === DEFAULT_FRONTEND.label
      ? DEFAULT_FRONTEND.detail
      : `Frontend: ${stack.frontend}`;
  const be =
    stack.backend === "none"
      ? "Frontend-only (no product API)"
      : stack.backend === DEFAULT_BACKEND.label
        ? DEFAULT_BACKEND.detail
        : `Backend: ${stack.backend}`;
  return [fe, be];
}

export function stackPolicyForPrompt(idea: string, clarifications: string[] = []): string {
  const stack = resolveProductStack(idea, clarifications);
  if (stack.userConstrained) {
    return [
      `User constrained stack → frontend: ${stack.frontend}; backend: ${stack.backend}.`,
      `Respect that choice. Still ship a real product (UI + persistence/API when backend ≠ none), not a static demo shell.`,
    ].join("\n");
  }
  return [
    `Default stack (user did not constrain languages): frontend React (Vite+TS under frontend/), backend Node.js (Express under backend/).`,
    `Ship a real product: React UI talks to the Node API for persistence. Do NOT ship HTML-only shells or frontend-only localStorage as the final product unless the user asked for frontend-only.`,
  ].join("\n");
}
