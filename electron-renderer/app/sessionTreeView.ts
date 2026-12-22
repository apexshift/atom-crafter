// consumer: editor session — pure tree derivations for the canvas and breadcrumbs (#706)
//
// Everything here is a function of the page model plus what the canvas
// reported (rendered paths, node states). No stores, no React — the session
// hook memoises these and hands the results to the canvas and the panels.

import { isInlineRun } from "../../engine/drag/treeSelection.js";
import { rendersOwnElement } from "../features/style-panel/class/liveClasses.js";
import { renderedClassLabel } from "../features/style-panel/class/classNames.js";
import { thenBranch } from "../features/structure/branches.js";
import { isDataBound } from "../features/props/component-model/bindings.js";
import { clientDirectiveOf } from "../../engine/page/astroMeta.ts";
import { describeNode, nodeAtPath, pathOfNode } from "../../engine/page/pageModelQueries.js";
import type { Node, PageModel } from "../../engine/page/pageModel";
import { isParent, isTag, nameOf } from '../../engine/page/node';

export function findNodeById(nodes: Node[] | null | undefined, id: string): Node | null {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    if (isParent(node) && Array.isArray(node.children)) {
      const found: Node | null = findNodeById(node.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function ancestorChain(nodes: Node[], id: string, trail: Node[] = []): Node[] | null {
  for (const node of nodes) {
    if (node.id === id) return [...trail, node];
    if (isParent(node) && Array.isArray(node.children)) {
      const r: Node[] | null = ancestorChain(node.children, id, [...trail, node]);
      if (r) return r;
    }
  }
  return null;
}

/** `"src/x.astro|0.2.1"` → `[0, 2, 1]` — the index trail after the file scope. */
export const trailOf = (p: string): number[] =>
  (String(p).split("|").pop() ?? "").split(".").map(Number);

/** Path of the file being edited, relative to the project, when drilled in. */
export function editedRelOf(
  editStack: readonly { path?: string }[],
  projectPath: string | null | undefined,
): string | null {
  const top = editStack.length > 1 ? editStack[editStack.length - 1] : null;
  if (!top?.path || !projectPath) return null;
  return top.path.replace(projectPath + "/", "");
}

/** The open file relative to `src/`, as the code dock and class panels name it. */
export function openFileSrcRelOf(
  openPath: string | null | undefined,
  projectPath: string | null | undefined,
): string | null {
  if (!openPath || !projectPath) return null;
  const rel = openPath.startsWith(projectPath + "/") ? openPath.slice(projectPath.length + 1) : openPath;
  return rel.startsWith("src/") ? rel.slice(4) : rel;
}

/** Canvas path of a node: its index trail, scoped by the edited file. */
export function canvasPathOf(
  model: PageModel | null | undefined,
  editedRel: string | null,
  id: string | null | undefined,
): string | null {
  if (!id || !model) return null;
  const trail = pathOfNode(model.nodes, id);
  if (!trail) return null;
  const path = trail.join(".");
  return editedRel ? `${editedRel}|${path}` : path;
}

/** Label a node as the breadcrumbs and canvas overlay name it. */
export function crumbLabelOf(
  n: Node,
  currentLayoutName: string,
  liveClassesById: Map<string, string[]> | null,
  model?: PageModel | null,
): string {
  const live = liveClassesById?.get(n.id);
  const fromModel = () => (model ? describeNode(model, n.id, [], live) : null);
  if (n.id === "layout") return currentLayoutName || nameOf(n) || "";
  switch (n.kind) {
    case "text": return "text";
    case "comment": return "comment";
    case "expr": return "code";
    case "map": {
      const head = typeof n.head === "string" ? n.head : "";
      const at = head.indexOf(".map");
      return at > 0 ? head.slice(0, at + 4) : "loop";
    }
    case "cond": return `if ${n.test}`;
    case "branch": return n.name === "else" ? "else" : "then";
    case "element":
    case "raw": {
      const labeled = fromModel();
      return labeled ?? renderedClassLabel(n, live);
    }
    default:
      if (n.kind === "component" && n.dynamicTag) {
        const labeled = fromModel();
        return labeled ?? renderedClassLabel(n, live);
      }
      if (n.kind === "component" && model) return describeNode(model, n.id, [], live);
      return nameOf(n) ?? "";
  }
}

export type Crumb = { id: string; label: string };

export function crumbsOf(
  pageName: string | null | undefined,
  model: PageModel | null | undefined,
  selectedId: string | null,
  label: (n: Node) => string,
): Crumb[] {
  const crumbs: Crumb[] = [];
  if (pageName != null) crumbs.push({ id: "", label: pageName.replace(/\.(astro|md)$/i, "") });
  if (model && selectedId === "frontmatter") {
    crumbs.push({ id: "frontmatter", label: "Frontmatter" });
  } else if (model && selectedId) {
    const chain = ancestorChain(model.nodes, selectedId) || [];
    crumbs.push(
      ...chain
        .filter((n, i) => n !== thenBranch(chain[i - 1]))
        .map((n) => ({ id: n.id, label: label(n) || nameOf(n) || n.kind })),
    );
  }
  return crumbs;
}

/** Ids of nodes that should render an element but drew nothing on the canvas. */
export function emptyNodeIdsOf(
  renderedPaths: Iterable<string> | null | undefined,
  model: PageModel | null | undefined,
  editedRel: string | null,
): Set<string> | null {
  if (!renderedPaths || !model) return null;
  const prefix = editedRel ? `${editedRel}|` : "";
  const live = new Set<string>();
  for (const p of renderedPaths) {
    const local = prefix && p.startsWith(prefix) ? p.slice(prefix.length) : p;
    const parts = local.split(".");
    for (let i = parts.length; i > 0; i--) live.add(parts.slice(0, i).join("."));
  }
  const MARKABLE = new Set(["element", "component", "map"]);
  const answers = (n: Node) => MARKABLE.has(n.kind) && rendersOwnElement(n);
  const ids = new Set<string>();
  const walk = (list: Node[], trail: number[], unmarked: boolean) => {
    list.forEach((n: Node, i: number) => {
      const t = [...trail, i];
      if (!unmarked && answers(n) && !live.has(t.join("."))) ids.add(n.id);
      if (isParent(n) && Array.isArray(n.children)) walk(n.children, t, unmarked || isInlineRun(n.children));
    });
  };
  walk(model.nodes, [], false);
  return ids;
}

export type NodeStates = {
  hidden?: Iterable<string> | null;
  inert?: Iterable<string> | null;
  before?: Iterable<string> | null;
  after?: Iterable<string> | null;
};
export type StateIds = {
  hidden: Set<string>;
  inert: Set<string>;
  /** Null until the canvas has reported. An empty set means nothing generates that box. */
  before: Set<string> | null;
  after: Set<string> | null;
};

/** Canvas-reported hidden/inert paths → node ids. */
export function stateIdsOf(
  nodeStates: NodeStates | null | undefined,
  model: PageModel | null | undefined,
  editedRel: string | null,
): StateIds {
  const empty = { hidden: new Set<string>(), inert: new Set<string>(), before: null, after: null };
  if (!nodeStates || !model) return empty;
  const prefix = editedRel ? `${editedRel}|` : "";
  const local = (p: string) => (prefix && p.startsWith(prefix) ? p.slice(prefix.length) : p);
  const byPath = new Map<string, Node>();
  const walk = (list: Node[], trail: number[]) => {
    list.forEach((n: Node, i: number) => {
      const t = [...trail, i];
      byPath.set(t.join("."), n);
      if (isParent(n) && Array.isArray(n.children)) walk(n.children, t);
    });
  };
  walk(model.nodes, []);
  const nodesFor = (paths: Iterable<string> | null | undefined) => {
    const nodes: Node[] = [];
    for (const p of paths || []) {
      const node = byPath.get(local(p));
      if (node) nodes.push(node);
    }
    return nodes;
  };
  const ids = (paths: Iterable<string> | null | undefined) => new Set(nodesFor(paths).map((node) => node.id));
  // A Fragment and a slot do not own an element. The canvas answers with
  // whatever sits in their run; that box belongs to the node that rendered it.
  const layerIds = (paths: Iterable<string> | null | undefined) =>
    new Set(nodesFor(paths).filter((node) => rendersOwnElement(node)).map((node) => node.id));
  return {
    hidden: ids(nodeStates.hidden),
    inert: ids(nodeStates.inert),
    before: layerIds(nodeStates.before),
    after: layerIds(nodeStates.after),
  };
}

/**
 * Keys identifying the selection across the edit stack — each drilled-in host
 * instance, then the selected node in the open file. Undo uses them to tell
 * whether a change it is about to revert is the one on screen.
 */
export function selectionKeysOf(
  editStack: readonly { path?: string; hostKey?: string | null }[],
  openPath: string | null | undefined,
  projectPath: string | null | undefined,
  model: PageModel | null | undefined,
  selectedId: string | null,
): string[] {
  const relOf = (abs: string | null | undefined) => {
    if (!abs || !projectPath) return null;
    return abs.replace(projectPath + "/", "");
  };
  const openRel = relOf(openPath);
  if (!openRel) return [];
  const leafTrail = model && selectedId ? pathOfNode(model.nodes, selectedId) : null;
  return [
    ...editStack
      .slice(1)
      .map((entry, i) => {
        const host = relOf(editStack[i]?.path);
        return entry.hostKey && host ? `${host}#${trailOf(entry.hostKey).join(".")}` : null;
      })
      .filter((x): x is string => typeof x === "string"),
    selectedId === "frontmatter"
      ? `${openRel}#frontmatter`
      : leafTrail
        ? `${openRel}#${leafTrail.join(".")}`
        : `${openRel}#`,
  ];
}

export type OverlayInfo = {
  label: string | undefined;
  kind: "component" | "map" | "element";
  tag: string | null | undefined;
  astroAsset: boolean;
  dynamicTag: boolean;
  nodeKind: string;
  isLayout: boolean;
  bound: boolean;
  clientDirective: ReturnType<typeof clientDirectiveOf> | null;
};

/** What the canvas hover overlay says about the node at a canvas path. */
export function overlayInfoOf(
  model: PageModel | null | undefined,
  p: string,
  currentLayoutName: string,
  label: (n: Node) => string,
): OverlayInfo | null {
  if (!model || !p) return null;
  const n = nodeAtPath(model.nodes, trailOf(p));
  if (!n) return null;
  const kind =
    n.kind === "component" && !n.dynamicTag
      ? "component"
      : n.kind === "map" || n.kind === "cond" || n.kind === "branch"
        ? "map"
        : "element";
  return {
    label: n.id === "layout" ? currentLayoutName || nameOf(n) : label(n),
    kind,
    tag: n.kind === "element" || n.kind === "raw" ? n.name : null,
    astroAsset: isTag(n) && !!n.astroAsset,
    dynamicTag: isTag(n) && !!n.dynamicTag,
    nodeKind: n.kind,
    isLayout: n.id === "layout",
    bound: kind === "element" && isDataBound(n),
    clientDirective: kind === "component" ? clientDirectiveOf(n) : null,
  };
}
