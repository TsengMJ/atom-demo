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

export {
  classifyIdeaIntent,
  classifyIdeaIntentFast,
  buildMockAgentIntent,
  intentAgentPrompt,
  parseIntentAgentJson,
} from "./intent";
export type { IdeaIntentResult, IdeaIntentInput } from "./intent";
export {
  detectIdeaKind,
  isScopeConfirmPhrase,
  buildClarifyQuestions,
  mikeClarifyOpener,
  buildMockAgentClarify,
  buildScopeFromConversation,
  parseClarifyAgentJson,
} from "./clarify";
export type { IdeaKind } from "./clarify";
export { viteReactScaffold } from "./vite-react-scaffold";
export { nodeBackendScaffold } from "./node-backend-scaffold";
export {
  DEFAULT_FRONTEND,
  DEFAULT_BACKEND,
  resolveProductStack,
  defaultStackScopeLines,
  stackPolicyForPrompt,
} from "./stack";
export type { DetectedStack } from "./stack";

import { buildScopeFromConversation } from "./clarify";
import { viteReactScaffold } from "./vite-react-scaffold";
import { nodeBackendScaffold } from "./node-backend-scaffold";
import { resolveProductStack } from "./stack";

/** Fallback scope seed from idea alone (no clarify turns yet). */
export function buildScopeFromIdea(idea: string): ScopeSummary {
  return buildScopeFromConversation(idea, []);
}

export function mikeDecomposeMessage(scope: ScopeSummary): {
  body: string;
  activity: ActivityStep[];
} {
  return {
    body: `目前草稿範圍「${scope.title}」。將實作：${scope.build.join("、")}。刻意不做：${scope.skip.join("、")}。若要改請直接說；確認後回「確認開始建置」。`,
    activity: [
      {
        text: "依對話整理 scope.md。",
        action: { label: "Wrote artifact scope.md", more: 1 },
      },
    ],
  };
}

/** Mock / seed: full-stack product — React frontend + Node backend (unless constrained). */
export function mockImplementWorkspace(params: {
  workspacePath: string;
  idea: string;
  projectId: string;
}): { files: Record<string, string>; assetNote: string } {
  const stack = resolveProductStack(params.idea);
  const files: Record<string, string> = {
    ...viteReactScaffold({
      idea: params.idea,
      projectId: params.projectId,
    }),
  };

  if (stack.backend !== "none") {
    if (stack.backend === "Node.js" || !stack.userConstrained) {
      Object.assign(
        files,
        nodeBackendScaffold({
          idea: params.idea,
          projectId: params.projectId,
        })
      );
    }
  }

  files["AGENTS.md"] = `# Relay project rules

## Product goal
Ship a **real product** the user can run and iterate — not a static HTML demo or fake shell.

## Default stack (unless user constrained)
- Frontend: **React** (Vite + TypeScript) in \`frontend/\`
- Backend: **Node.js** (Express) in \`backend/\`

Detected for this idea: frontend=${stack.frontend}, backend=${stack.backend}.

## Must
- Implement domain UI in React (\`frontend/src/\`).
- Persist via the Node API (\`backend/\`) — not only Relay preview-data or localStorage.
- \`cd frontend && npm install && npm run build\` must succeed.
- \`cd backend && npm install && npm start\` must succeed.
- First write root \`preview.html\` as an interactive HTML prototype (interim Preview).
- Then ship Vite \`frontend/dist/\` as the real product — do not stop at the HTML prototype.
`;

  return { files, assetNote: "Call relay-asset-gen for icon.png" };
}
