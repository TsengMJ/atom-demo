export type Stage =
  | "clarify"
  | "decompose"
  | "confirm"
  | "implement"
  | "polish"
  | "done";

export type Persona = "mike" | "alex" | "system" | "user";

export type ActivityStep = {
  text: string;
  action?: { label: string; more?: number };
};

export type ScopeSummary = {
  build: string[];
  skip: string[];
  title: string;
};

export function buildScopeFromIdea(idea: string): ScopeSummary {
  const title = idea.trim().slice(0, 40) || "Untitled app";
  return {
    title,
    build: ["核心互動流程", "資料持久化", "乾淨單頁 UI"],
    skip: ["登入／帳號", "即時多人協作", "原生行動 App"],
  };
}

export function mikeDecomposeMessage(scope: ScopeSummary): {
  body: string;
  activity: ActivityStep[];
} {
  return {
    body: `已釐清最小可行範圍「${scope.title}」。進入實現前請確認（唯一人工門檻）。`,
    activity: [
      {
        text: "解析構想關鍵實體與主流程。",
        action: { label: "Wrote artifact scope.md", more: 1 },
      },
      {
        text: `將實作：${scope.build.join("、")}。刻意不做：${scope.skip.join("、")}。`,
      },
    ],
  };
}

export function mockImplementWorkspace(params: {
  workspacePath: string;
  idea: string;
  projectId: string;
}): { files: Record<string, string>; assetNote: string } {
  const files: Record<string, string> = {
    "AGENTS.md": `# Relay project rules
When you need icons/logos/images, run:
\`npx relay-asset-gen --project ${params.projectId} --prompt "..." --filename icon.png\`
Do not invent broken external image URLs.
`,
    "frontend/src/store.ts": `export type Todo = { id: string; title: string; done: boolean };
export function loadTodos(): Todo[] {
  try { return JSON.parse(localStorage.getItem("relay.todos") || "[]"); } catch { return []; }
}
export function saveTodos(items: Todo[]) {
  localStorage.setItem("relay.todos", JSON.stringify(items));
}
`,
    "frontend/src/app.tsx": `// Generated app shell for: ${params.idea.replace(/\n/g, " ").slice(0, 120)}
export function App() { return null }
`,
    "README.md": `# Generated app\n\nIdea: ${params.idea}\n`,
  };
  return { files, assetNote: "Call relay-asset-gen for icon.png" };
}
