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
export { richProductScaffold } from "./rich-scaffold";
export {
  QUALITY_AB_VARIANTS,
  parseQualityAbVariant,
  thickBuildLines,
  thickClarifyExtraQuestion,
  scopeDepthPromptBlock,
  qualityAbPromptBlock,
  scoreWorkspaceQuality,
  QUALITY_GATE_PASS_TOTAL,
} from "./quality-ab";
export type { QualityAbVariant, QualityScoreBreakdown } from "./quality-ab";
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
import { richProductScaffold } from "./rich-scaffold";
import { resolveProductStack } from "./stack";
import type { QualityAbVariant } from "./quality-ab";

/** Fallback scope seed from idea alone (no clarify turns yet). */
export function buildScopeFromIdea(idea: string, abVariant: QualityAbVariant = "control"): ScopeSummary {
  return buildScopeFromConversation(idea, [], abVariant);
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
  abVariant?: QualityAbVariant;
}): { files: Record<string, string>; assetNote: string } {
  const stack = resolveProductStack(params.idea);
  const scaffold =
    params.abVariant === "scaffold"
      ? richProductScaffold({
          idea: params.idea,
          projectId: params.projectId,
        })
      : viteReactScaffold({
          idea: params.idea,
          projectId: params.projectId,
        });
  const files: Record<string, string> = {
    ...scaffold,
  };

  if (params.abVariant !== "scaffold" && stack.backend !== "none") {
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
- Before \`preview.html\`: research 2–4 mainstream similar products; write \`.relay/presentation-research.md\`.
- Then write root \`preview.html\` applying those presentation decisions (credible, media-backed; interim Preview).
- Then ship Vite \`frontend/dist/\` with the same quality — do not stop at a sparse HTML shell.
- Responsive Web + H5 (~1280 / ~390): no horizontal overflow. Relay may browser-QA Preview after build and ask you to fix findings.
`;

  return { files, assetNote: "Call relay-asset-gen for icon.png" };
}
