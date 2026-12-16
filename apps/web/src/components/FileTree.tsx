"use client";

import { useEffect, useMemo, useState } from "react";

export type CodeFile = { name: string; path: string; type: string };

type DirNode = {
  kind: "dir";
  name: string;
  path: string;
  children: TreeNode[];
};

type FileNode = {
  kind: "file";
  name: string;
  path: string;
};

type TreeNode = DirNode | FileNode;

function buildTree(files: CodeFile[]): TreeNode[] {
  type MutableDir = {
    kind: "dir";
    name: string;
    path: string;
    dirs: Map<string, MutableDir>;
    files: FileNode[];
  };

  const root: MutableDir = { kind: "dir", name: "", path: "", dirs: new Map(), files: [] };

  for (const file of files) {
    if (file.type && file.type !== "file") continue;
    const parts = file.path.split("/").filter(Boolean);
    if (!parts.length) continue;
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i]!;
      const nextPath = cur.path ? `${cur.path}/${seg}` : seg;
      let child = cur.dirs.get(seg);
      if (!child) {
        child = { kind: "dir", name: seg, path: nextPath, dirs: new Map(), files: [] };
        cur.dirs.set(seg, child);
      }
      cur = child;
    }
    const name = parts[parts.length - 1]!;
    cur.files.push({ kind: "file", name, path: file.path });
  }

  const toNodes = (dir: MutableDir): TreeNode[] => {
    const dirs = [...dir.dirs.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(
        (d): DirNode => ({
          kind: "dir",
          name: d.name,
          path: d.path,
          children: toNodes(d),
        })
      );
    const files = dir.files.sort((a, b) => a.name.localeCompare(b.name));
    return [...dirs, ...files];
  };

  return toNodes(root);
}

function collectDirPaths(nodes: TreeNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.kind === "dir") {
      out.push(n.path);
      collectDirPaths(n.children, out);
    }
  }
  return out;
}

function fileGlyph(name: string): string {
  if (/\.(tsx|jsx)$/i.test(name)) return "⚛";
  if (/\.(ts|js|mjs|cjs)$/i.test(name)) return "JS";
  if (/\.html?$/i.test(name)) return "<>";
  if (/\.css$/i.test(name)) return "#";
  if (/\.json$/i.test(name)) return "{}";
  if (/\.md$/i.test(name)) return "MD";
  return "·";
}

export function FileTree({
  files,
  activePath,
  onSelect,
}: {
  files: CodeFile[];
  activePath: string;
  onSelect: (path: string) => void;
}) {
  const tree = useMemo(() => buildTree(files), [files]);
  const allDirs = useMemo(() => collectDirPaths(tree), [tree]);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    // Expand all folders by default; keep folders that contain the active file open
    const next: Record<string, boolean> = {};
    for (const d of allDirs) next[d] = true;
    if (activePath) {
      const parts = activePath.split("/");
      let acc = "";
      for (let i = 0; i < parts.length - 1; i++) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i]!;
        next[acc] = true;
      }
    }
    setOpen(next);
  }, [allDirs, activePath]);

  if (!files.length) {
    return <p className="px-2 py-3 text-xs text-neutral-500">尚無專案檔案</p>;
  }

  return (
    <div className="select-none py-1 font-mono text-[12px] text-neutral-700" role="tree">
      {tree.map((node) => (
        <TreeItem
          key={node.path || node.name}
          node={node}
          depth={0}
          open={open}
          activePath={activePath}
          onToggle={(path) => setOpen((prev) => ({ ...prev, [path]: !prev[path] }))}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}

function TreeItem({
  node,
  depth,
  open,
  activePath,
  onToggle,
  onSelect,
}: {
  node: TreeNode;
  depth: number;
  open: Record<string, boolean>;
  activePath: string;
  onToggle: (path: string) => void;
  onSelect: (path: string) => void;
}) {
  const pad = 8 + depth * 12;

  if (node.kind === "dir") {
    const isOpen = open[node.path] !== false;
    return (
      <div role="treeitem" aria-expanded={isOpen}>
        <button
          type="button"
          className="flex w-full items-center gap-1 rounded-md px-1 py-1 text-left hover:bg-neutral-100"
          style={{ paddingLeft: pad }}
          onClick={() => onToggle(node.path)}
        >
          <span className="w-3 shrink-0 text-[10px] text-neutral-400">{isOpen ? "▾" : "▸"}</span>
          <span
            className="grid h-4 w-4 shrink-0 place-items-center rounded-[3px] bg-amber-100 text-[9px] font-bold text-amber-800"
            aria-hidden
          >
            {isOpen ? "−" : "+"}
          </span>
          <span className="truncate font-medium text-neutral-800">{node.name}</span>
        </button>
        {isOpen &&
          node.children.map((child) => (
            <TreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              open={open}
              activePath={activePath}
              onToggle={onToggle}
              onSelect={onSelect}
            />
          ))}
      </div>
    );
  }

  const active = activePath === node.path;
  return (
    <button
      type="button"
      role="treeitem"
      title={node.path}
      className={`flex w-full items-center gap-1.5 rounded-md px-1 py-1 text-left ${
        active ? "bg-neutral-200 font-semibold text-neutral-900 dark:bg-neutral-700" : "hover:bg-neutral-100"
      }`}
      style={{ paddingLeft: pad + 4 }}
      onClick={() => onSelect(node.path)}
    >
      <span className="w-3 shrink-0" />
      <span className="grid h-4 w-4 shrink-0 place-items-center rounded bg-white text-[8px] font-bold text-neutral-500 ring-1 ring-neutral-200">
        {fileGlyph(node.name)}
      </span>
      <span className="truncate">{node.name}</span>
    </button>
  );
}
