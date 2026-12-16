import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { backendSourceFingerprint, isBackendSourceStale } from "./project-backend";

describe("backend source fingerprint", () => {
  let workspace: string;

  beforeEach(() => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), "relay-be-sig-"));
    fs.mkdirSync(path.join(workspace, "backend", "src"), { recursive: true });
    fs.writeFileSync(path.join(workspace, "backend", "package.json"), '{"name":"t"}');
    fs.writeFileSync(
      path.join(workspace, "backend", "src", "server.mjs"),
      'import express from "express";\nconst app=express();\napp.get("/health",(_,r)=>r.json({ok:true}));\napp.listen(0);\n'
    );
  });

  afterEach(() => {
    try {
      fs.rmSync(workspace, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it("changes when server.mjs is updated", () => {
    const a = backendSourceFingerprint(workspace);
    expect(a.length).toBeGreaterThan(10);
    // ensure mtime advances
    const server = path.join(workspace, "backend", "src", "server.mjs");
    const prev = fs.readFileSync(server, "utf8");
    fs.writeFileSync(server, `${prev}\napp.get("/api/cars",(_,r)=>r.json({cars:[]}));\n`);
    const b = backendSourceFingerprint(workspace);
    expect(b).not.toBe(a);
  });

  it("isBackendSourceStale when sig missing or mismatched", () => {
    expect(isBackendSourceStale(workspace)).toBe(true);
    const sig = backendSourceFingerprint(workspace);
    fs.mkdirSync(path.join(workspace, ".relay"), { recursive: true });
    fs.writeFileSync(path.join(workspace, ".relay", "backend.source-sig"), sig);
    expect(isBackendSourceStale(workspace)).toBe(false);

    const server = path.join(workspace, "backend", "src", "server.mjs");
    fs.writeFileSync(server, `${fs.readFileSync(server, "utf8")}\n// touch\n`);
    expect(isBackendSourceStale(workspace)).toBe(true);
  });
});
