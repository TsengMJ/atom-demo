import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { assertProjectAccess, accessDenied } from "@/lib/access";
import { assertInsideWorkspace } from "@/lib/paths";

export const runtime = "nodejs";

type Db = {
  meta: { title: string; idea: string };
  items: Array<{ id: string; text: string; createdAt: string; payload?: unknown }>;
  updatedAt: string;
};

function dbPath(workspace: string) {
  return path.join(workspace, "backend", "data", "db.json");
}

function defaultDb(project: { title: string; idea: string }): Db {
  return {
    meta: { title: project.title || "App", idea: project.idea || "" },
    items: [],
    updatedAt: new Date().toISOString(),
  };
}

function loadDb(workspace: string, project: { title: string; idea: string }): Db {
  const file = dbPath(workspace);
  try {
    if (!fs.existsSync(file)) return defaultDb(project);
    return JSON.parse(fs.readFileSync(file, "utf8")) as Db;
  } catch {
    return defaultDb(project);
  }
}

function saveDb(workspace: string, db: Db) {
  const file = assertInsideWorkspace(workspace, dbPath(workspace));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  db.updatedAt = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(db, null, 2));
}

async function handle(
  req: Request,
  ctx: { params: Promise<{ id: string; path?: string[] }> }
) {
  const { id, path: parts } = await ctx.params;
  const access = assertProjectAccess(req, id);
  if (!access.ok) return accessDenied(access);

  const rel = (parts || []).join("/");
  const workspace = access.project.workspace_path;
  const project = { title: access.project.title, idea: access.project.idea };

  if (rel === "health" || rel === "") {
    return NextResponse.json({ ok: true, service: "relay-product-api-proxy" });
  }

  if (rel === "api/meta") {
    return NextResponse.json(loadDb(workspace, project).meta);
  }

  if (rel === "api/items" && req.method === "GET") {
    const db = loadDb(workspace, project);
    return NextResponse.json({ items: db.items, updatedAt: db.updatedAt });
  }

  if (rel === "api/items" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as { text?: string; title?: string };
    const text = String(body.text || body.title || "").trim();
    if (!text) return NextResponse.json({ error: "text_required" }, { status: 400 });
    const db = loadDb(workspace, project);
    const item = {
      id: `i_${Date.now().toString(36)}`,
      text,
      createdAt: new Date().toISOString(),
      payload: body,
    };
    db.items.unshift(item);
    saveDb(workspace, db);
    return NextResponse.json(item, { status: 201 });
  }

  const del = rel.match(/^api\/items\/([^/]+)$/);
  if (del && req.method === "DELETE") {
    const db = loadDb(workspace, project);
    const before = db.items.length;
    db.items = db.items.filter((x) => x.id !== del[1]);
    saveDb(workspace, db);
    return NextResponse.json({ ok: true, removed: before - db.items.length });
  }

  return NextResponse.json({ error: "not_found", path: rel }, { status: 404 });
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
export const PUT = handle;
