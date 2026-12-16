/** Vite + React + TypeScript product scaffold (shippable app, not a static HTML demo). */

export function viteReactScaffold(params: {
  idea: string;
  projectId: string;
  title?: string;
}): Record<string, string> {
  const idea = params.idea.replace(/\n/g, " ").trim();
  const title = (params.title || idea.slice(0, 40) || "Relay App").replace(/"/g, '\\"');
  const ideaJson = JSON.stringify(idea);
  const titleJson = JSON.stringify(title);

  return {
    "AGENTS.md": `# Relay project rules

## Product goal
Ship a **real runnable product**, not a static HTML demo.

## Default stack
- Frontend: **React** (Vite + TypeScript) in \`frontend/\`
- Backend: **Node.js** (Express) in \`backend/\` — unless the user constrained otherwise

## Must
- Implement the real product UI in React (\`frontend/src/\`), not a one-off static HTML page.
- Wire UI to the Node API for persistence (see \`backend/\`). Do not stop at localStorage-only.
- \`frontend\`: \`npm install && npm run build\` must succeed.
- \`backend\`: \`npm install && npm start\` must succeed.
- Visuals: MUST wire files listed in \`assets/MEDIA_PLAN.json\` (and other \`assets/*\`) into the UI. Prefer stock web media already seeded; else fetch free stock into \`assets/\` OR invent CSS/SVG/canvas. Never call Higgsfield / paid image APIs. Never leave seeded hero/product/work files unused.
- Context: \`.relay/chat-history.md\` (Relay dialogue) and \`.relay/context.md\` (paths). On a new Cursor session, read these before continuing.

## Preview & presentation research
1. **Before** \`preview.html\`: research 2–4 mainstream similar products; write \`.relay/presentation-research.md\` (references, layout/visual patterns, **desktop vs mobile/H5**, concrete decisions).
2. Write root \`preview.html\` that applies those decisions — credible first viewport, real media from \`assets/\`, not a sparse toy form. Interim only.
3. Ship \`frontend/dist/\` (Vite) with the same presentation quality — Preview prefers dist when ready.

## Responsive Web + H5 (mandatory)
Relay Preview switches between full-width Web and ~390px mobile. Both MUST look correct:
- \`viewport\` meta on HTML entries; fluid layouts (flex/grid + \`max-width\` media queries).
- No horizontal scroll / clipped controls at ~390px; stack multi-column sections on small screens.
- Images scale (\`max-width:100%\`, \`object-fit\`); touch targets usable on phone; do not rely on hover for core actions.
- After implement, Relay opens Preview in a real browser (desktop + H5) and may send a remediation turn if overflow/empty/error is found.
`,

    "README.md": `# ${title}

Idea: ${idea}

## Stack (default)
- Frontend: Vite + React + TypeScript (\`frontend/\`)
- Backend: Node.js + Express (\`backend/\`)

## Develop
\`\`\`bash
# API
cd backend && npm install && npm run dev

# UI (another terminal)
cd frontend && npm install && npm run dev
\`\`\`

## Build UI
\`\`\`bash
cd frontend && npm install && npm run build
\`\`\`
`,

    "frontend/package.json": `{
  "name": "relay-app-${params.projectId.slice(-8).toLowerCase()}",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.4",
    "typescript": "~5.7.2",
    "vite": "^6.0.0"
  }
}
`,

    "frontend/vite.config.ts": `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
`,

    "frontend/tsconfig.json": `{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": false,
    "noUnusedParameters": false,
    "noFallthroughCasesInSwitch": true,
    "noUncheckedSideEffectImports": true
  },
  "include": ["src"]
}
`,

    "frontend/tsconfig.node.json": `{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2023"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true
  },
  "include": ["vite.config.ts"]
}
`,

    "frontend/index.html": `<!doctype html>
<html lang="zh-Hant">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title.replace(/</g, "")}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,

    "frontend/src/vite-env.d.ts": `/// <reference types="vite/client" />
`,

    "frontend/src/main.tsx": `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
`,

    "frontend/src/styles.css": `:root {
  color: #111;
  background: #f6f6f4;
  font-family: "Segoe UI", ui-sans-serif, system-ui, sans-serif;
  line-height: 1.5;
}
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; }
button, input, textarea {
  font: inherit;
}
`,

    "frontend/src/lib/api.ts": `declare global {
  interface Window {
    __RELAY_SHARE__?: string;
  }
}

/** Relay Preview: /api/projects/:id/backend. Local Vite: 127.0.0.1:PORT. */
export function getApiBase(): string {
  const m = window.location.pathname.match(/\\/api\\/projects\\/([^/]+)\\/app/);
  if (m?.[1]) return \`/api/projects/\${m[1]}/backend\`;
  const port = (import.meta as { env?: { VITE_API_PORT?: string } }).env?.VITE_API_PORT || "8787";
  return \`http://127.0.0.1:\${port}\`;
}

export async function apiFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  const share = typeof window !== "undefined" ? window.__RELAY_SHARE__ : "";
  if (share) headers.set("x-relay-share", share);
  if (init.body != null && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const url = \`\${getApiBase()}/\${String(path).replace(/^\\//, "")}\`;
  const res = await fetch(url, { ...init, headers, credentials: "same-origin" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (data as { error?: string | { message?: string } }).error;
    const msg = typeof err === "string" ? err : err?.message || \`http_\${res.status}\`;
    throw new Error(msg);
  }
  return data as T;
}
`,

    "frontend/src/lib/idea.ts": `export const IDEA = ${ideaJson};
export const TITLE = ${titleJson};
`,

    "frontend/src/App.tsx": `import { useEffect, useState } from "react";
import { IDEA, TITLE } from "./lib/idea";
import { apiFetch } from "./lib/api";

type Item = { id: string; text: string; createdAt: string };

export default function App() {
  const [email, setEmail] = useState("");
  const [joined, setJoined] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [note, setNote] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const remote = await apiFetch<{ items?: Item[] }>("api/items");
        if (!cancelled) setItems(remote.items || []);
      } catch {
        /* first paint — backend may still be starting */
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function addItem() {
    const t = note.trim();
    if (!t) return;
    setNote("");
    try {
      const item = await apiFetch<Item>("api/items", {
        method: "POST",
        body: JSON.stringify({ text: t, email }),
      });
      setItems((prev) => [item, ...prev]);
      if (email) setJoined(true);
    } catch {
      /* ignore */
    }
  }

  return (
    <div style={{ minHeight: "100vh" }}>
      <header
        style={{
          padding: "48px 24px 40px",
          background: "linear-gradient(135deg, #111 0%, #333 100%)",
          color: "#fff",
        }}
      >
        <p style={{ opacity: 0.7, margin: 0, fontSize: 13 }}>可預覽產品骨架</p>
        <h1 style={{ margin: "8px 0 12px", fontSize: 36, letterSpacing: "-0.03em" }}>{TITLE}</h1>
        <p style={{ margin: 0, maxWidth: 560, opacity: 0.85 }}>{IDEA}</p>
      </header>

      <main style={{ maxWidth: 720, margin: "0 auto", padding: 24 }}>
        <section
          style={{
            background: "#fff",
            border: "1px solid #e8e8e8",
            borderRadius: 16,
            padding: 20,
            marginBottom: 16,
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: 18 }}>開始使用</h2>
          <p style={{ color: "#666", fontSize: 14 }}>
            骨架：請改成符合構想的完整產品流程（介面＋可留存資料）。
          </p>
          <label style={{ display: "block", fontSize: 13, color: "#666" }}>Email</label>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            style={{
              width: "100%",
              marginTop: 6,
              marginBottom: 12,
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid #ddd",
            }}
          />
          <button
            type="button"
            disabled={!ready}
            onClick={() => void addItem()}
            style={{
              border: 0,
              background: "#111",
              color: "#fff",
              borderRadius: 10,
              padding: "10px 14px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {joined ? "已送出（寫入 API）" : "提交並寫入 API"}
          </button>
        </section>

        <section
          style={{
            background: "#fff",
            border: "1px solid #e8e8e8",
            borderRadius: 16,
            padding: 20,
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: 18 }}>API 資料</h2>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="寫一筆到後端…"
              style={{
                flex: 1,
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid #ddd",
              }}
            />
            <button
              type="button"
              onClick={() => void addItem()}
              style={{
                border: 0,
                background: "#111",
                color: "#fff",
                borderRadius: 10,
                padding: "10px 14px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Add
            </button>
          </div>
          <ul style={{ paddingLeft: 18, marginBottom: 0 }}>
            {items.map((n) => (
              <li key={n.id} style={{ marginTop: 8 }}>
                {n.text}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
`,
  };
}
