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

## Preview
Write root \`preview.html\` first as an interactive HTML prototype so Relay can show something immediately. Then ship \`frontend/dist/\` (Vite) — Preview prefers dist when ready. \`preview.html\` is interim only, not the final product.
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

    "frontend/src/lib/relay.ts": `/** Talk to Relay host APIs via parent postMessage (opaque iframe safe). */
export type RelayApiOptions = { method?: string; body?: unknown; projectId?: string };

export function relayApi<T = unknown>(path: string, options: RelayApiOptions = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = "r" + Math.random().toString(36).slice(2);
    const onMsg = (ev: MessageEvent) => {
      const d = ev.data;
      if (!d || d.type !== "relay-preview-result" || d.id !== id) return;
      window.removeEventListener("message", onMsg);
      if (d.ok) resolve(d.body as T);
      else reject(new Error(d.error || "fail"));
    };
    window.addEventListener("message", onMsg);
    parent.postMessage(
      {
        type: "relay-preview-request",
        id,
        projectId: options.projectId || "",
        path,
        method: options.method || "GET",
        body: options.body ?? null,
      },
      "*"
    );
  });
}
`,

    "frontend/src/lib/idea.ts": `export const IDEA = ${ideaJson};
export const TITLE = ${titleJson};
`,

    "frontend/src/App.tsx": `import { useEffect, useMemo, useState } from "react";
import { IDEA, TITLE } from "./lib/idea";
import { relayApi } from "./lib/relay";

type Item = { id: string; text: string; createdAt: string };

export default function App() {
  const [email, setEmail] = useState("");
  const [joined, setJoined] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [note, setNote] = useState("");
  const [ready, setReady] = useState(false);
  const projectId = useMemo(() => {
    const m = location.pathname.match(/\\/api\\/projects\\/([^/]+)\\//);
    return m?.[1] || "";
  }, []);

  const api = (path: string, options?: { method?: string; body?: unknown }) => {
    if (!projectId) {
      // Local Vite-only fallback (Preview uses Relay /backend or /product-api when projectId is present).
      return fetch(\`http://127.0.0.1:8787/\${path.replace(/^\\//, "")}\`, {
        method: options?.method || "GET",
        headers: options?.body != null ? { "Content-Type": "application/json" } : undefined,
        body: options?.body != null ? JSON.stringify(options.body) : undefined,
      }).then(async (r) => {
        if (!r.ok) throw new Error("api_fail");
        return r.json();
      });
    }
    return relayApi(\`/api/projects/\${projectId}/product-api/\${path.replace(/^\\//, "")}\`, {
      ...options,
      projectId,
    });
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const remote = (await api("api/items")) as { items?: Item[] };
        if (!cancelled) setItems(remote.items || []);
      } catch {
        /* first paint */
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  async function addItem() {
    const t = note.trim();
    if (!t) return;
    setNote("");
    try {
      const item = (await api("api/items", { method: "POST", body: { text: t, email } })) as Item;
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
        <p style={{ opacity: 0.7, margin: 0, fontSize: 13 }}>React + Node.js product</p>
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
            骨架：React UI → Node API（backend/）。請改成符合構想的完整產品流程。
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
