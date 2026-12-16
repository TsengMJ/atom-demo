import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ensurePreviewMatchesIdea, writeFileSafe } from "./projects";
import { withDb } from "./store";

function freshDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "relay-preview-proto-"));
  process.env.RELAY_DATA_DIR = dir;
  return dir;
}

describe("preview.html prototype heal", () => {
  let dataDir: string;
  let workspace: string;

  beforeEach(() => {
    dataDir = freshDataDir();
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), "relay-ws-"));
    withDb((db) => {
      db.projects.push({
        id: "p-proto",
        title: "Cafe Menu",
        idea: "A cafe menu browser",
        status: "running",
        share_token: "share-proto",
        workspace_path: workspace,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });
  });

  afterEach(() => {
    delete process.env.RELAY_DATA_DIR;
    try {
      fs.rmSync(dataDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    try {
      fs.rmSync(workspace, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it("writes preview.html only when missing", () => {
    const previewPath = path.join(workspace, "preview.html");
    expect(fs.existsSync(previewPath)).toBe(false);
    ensurePreviewMatchesIdea("p-proto");
    expect(fs.existsSync(previewPath)).toBe(true);
    const first = fs.readFileSync(previewPath, "utf8");
    expect(first.length).toBeGreaterThan(40);

    fs.writeFileSync(previewPath, "<!doctype html><html><body>CURSOR-PROTO</body></html>");
    ensurePreviewMatchesIdea("p-proto");
    expect(fs.readFileSync(previewPath, "utf8")).toContain("CURSOR-PROTO");
  });

  it("allows editing root preview.html via writeFileSafe", () => {
    writeFileSafe("p-proto", "preview.html", "<!doctype html><html><body>edited</body></html>");
    expect(fs.readFileSync(path.join(workspace, "preview.html"), "utf8")).toContain("edited");
  });
});
