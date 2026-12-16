/** Node.js (Express) API scaffold — default backend when language is unconstrained. */

export function nodeBackendScaffold(params: {
  idea: string;
  projectId: string;
  title?: string;
}): Record<string, string> {
  const idea = params.idea.replace(/\n/g, " ").trim();
  const title = (params.title || idea.slice(0, 40) || "Relay API").replace(/"/g, '\\"');
  const ideaJson = JSON.stringify(idea);
  const titleJson = JSON.stringify(title);

  return {
    "backend/package.json": `{
  "name": "relay-api-${params.projectId.slice(-8).toLowerCase()}",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "node --watch src/server.mjs",
    "start": "node src/server.mjs",
    "test": "node --test"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "express": "^4.21.2"
  }
}
`,

    "backend/src/store.mjs": `import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.join(__dirname, "..", "data", "db.json");

const defaultDb = () => ({
  meta: { title: ${titleJson}, idea: ${ideaJson} },
  items: [],
  updatedAt: new Date().toISOString(),
});

export function loadDb() {
  try {
    if (!fs.existsSync(DATA_PATH)) return defaultDb();
    return JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  } catch {
    return defaultDb();
  }
}

export function saveDb(db) {
  fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
  db.updatedAt = new Date().toISOString();
  fs.writeFileSync(DATA_PATH, JSON.stringify(db, null, 2));
  return db;
}
`,

    "backend/src/server.mjs": `import express from "express";
import cors from "cors";
import { loadDb, saveDb } from "./store.mjs";

const PORT = Number(process.env.PORT || process.env.RELAY_BACKEND_PORT || 8787);
const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "relay-product-api" });
});

app.get("/api/meta", (_req, res) => {
  const db = loadDb();
  res.json(db.meta);
});

app.get("/api/items", (_req, res) => {
  const db = loadDb();
  res.json({ items: db.items, updatedAt: db.updatedAt });
});

app.post("/api/items", (req, res) => {
  const text = String(req.body?.text || req.body?.title || "").trim();
  if (!text) return res.status(400).json({ error: "text_required" });
  const db = loadDb();
  const item = {
    id: \`i_\${Date.now().toString(36)}\`,
    text,
    createdAt: new Date().toISOString(),
    ...((req.body && typeof req.body === "object") ? { payload: req.body } : {}),
  };
  db.items.unshift(item);
  saveDb(db);
  res.status(201).json(item);
});

app.delete("/api/items/:id", (req, res) => {
  const db = loadDb();
  const before = db.items.length;
  db.items = db.items.filter((x) => x.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true, removed: before - db.items.length });
});

app.listen(PORT, () => {
  console.log(\`Product API on http://127.0.0.1:\${PORT}\`);
});
`,

    "backend/README.md": `# ${title} — API

Idea: ${idea}

## Stack
- Node.js + Express
- JSON file store in \`backend/data/db.json\` (swap for Postgres/SQLite when you harden)

## Run
\`\`\`bash
cd backend
npm install
npm run dev
\`\`\`

Listen on \`process.env.PORT\` (Relay allocates a per-project port and proxies
\`/api/projects/:id/backend\`). Local fallback only: \`http://127.0.0.1:$PORT\`.
- \`GET /health\`
- \`GET /api/meta\`
- \`GET|POST /api/items\`
- \`DELETE /api/items/:id\`

Replace routes/handlers with domain logic for this product (cart, bookings, scores, etc.).
`,

    "backend/.gitignore": `node_modules/
data/
`,
  };
}
