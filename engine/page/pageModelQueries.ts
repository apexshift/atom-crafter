// consumer: page-model tree queries extracted from App.tsx (#678).
// Pure tree-query functions over PageModel / Node. No React, no IPC.
// These are read-only walks — they never mutate the tree.

import { VOID_TAGS } from '../schema/elementSchemas.js';
import { isInlineOnly } from './inlineContent.ts';
import type { Node, PageModel } from './pageModel.js';
import { childrenOf, hasProps, isParent, isTag, nodeNoun, propsOf } from './node.js';
import { elementClasses } from '../class/classNames.ts';
import { isElementClass } from '../../shared/elementClass.ts';
import { noteText } from '../drag/treeSelection.js';

// ---------------------------------------------------------------------------
// Internal helpers (non-exported)
// ---------------------------------------------------------------------------

// Loops and conditionals render their children straight through, so a `slot`
// under one is still read by whatever component sits above it.
const SLOT_TRANSPARENT = new Set(["map", "cond", "branch", "chunk-group"]);

// First element with this tag, depth-first. Used to land the selection on a
// layout's <body> when it is opened: the html/head wrapper above it is not
// what anyone came to edit, and <body> is the page's real root.
function findElementByTag(
  nodes: Node[] | null | undefined,
  tag: string,
): Node | null {
  for (const n of nodes || []) {
    if (n.kind === "element" && String(n.name).toLowerCase() === tag) return n;
    if (isParent(n) && Array.isArray(n.children)) {
      const found: Node | null = findElementByTag(n.children, tag);
      if (found) return found;
    }
  }
  return null;
}

// `data.map((item[, index]) => (` → its pieces, or null when the head is
// hand-written code the loop editor can't model.
function parseLoopHead(
  head: unknown,
): { data: string; item: string; index: string } | null {
  const m = String(head || "").match(
    /^([\s\S]*?)\.map\(\s*\(\s*([A-Za-z_$][\w$]*)\s*(?:,\s*([A-Za-z_$][\w$]*)\s*)?\)\s*=>\s*\($/,
  );
  return m ? { data: m[1]!.trim(), item: m[2]!, index: m[3] || "" } : null;
}

// ---------------------------------------------------------------------------
// Exported query functions
// ---------------------------------------------------------------------------

// Whether a subtree reads anything from the file it currently sits in — an
// expression, a conditional, a loop, or a prop written as code. Moved into a
// component, those names aren't in scope any more: `{title}` in a page reads
// the page's `title`, and in Card.astro it reads nothing at all.
export function usesPageScope(node: Node | null | undefined): boolean {
  if (!node || typeof node !== "object") return false;
  if (["expr", "cond", "map", "branch"].includes(node.kind)) return true;
  for (const value of Object.values(propsOf(node) || {})) {
    if (value && value.type === "expr") return true;
  }
  return (childrenOf(node) || []).some(usesPageScope);
}

export type ParentList = { list: Node[]; index: number };

export function findParentList(model: PageModel, id: string): ParentList | null {
  const search = (list: Node[]): ParentList | null => {
    const index = list.findIndex((n: Node) => n.id === id);
    if (index !== -1) return { list, index };
    for (const node of list) {
      if (isParent(node) && Array.isArray(node.children)) {
        const found: ParentList | null = search(node.children);
        if (found) return found;
      }
    }
    return null;
  };
  return search(model.nodes);
}

const NOTE_MAX = 32;

export function describeNode(
  model: PageModel | null | undefined,
  id: string,
  editing: readonly string[] = [],
  live?: readonly string[],
): string {
  const found = model ? findParentList(model, id) : null;
  if (!found) return 'node';
  const node = found.list[found.index];
  if (!node) return 'node';
  const noun = nodeNoun(node);
  const label = editing.includes('label') ? '' : labelAbove(found.list, found.index);
  if (label) return `${noun} / ${label.length > NOTE_MAX ? label.slice(0, NOTE_MAX - 1) + '…' : label}`;
  const shared = editing.includes('class') ? undefined : sharedClass(node, live);
  return shared ? `${noun}.${shared}` : noun;
}

export function labelAbove(list: readonly Node[], index: number): string {
  const node = list[index];
  const above = list[index - 1];
  if (!node || !isTag(node) || above?.kind !== 'comment') return '';
  return noteText(above.value).replace(/\s+/g, ' ');
}

export function sharedClass(node: Node, live?: readonly string[]): string | undefined {
  if (!hasProps(node)) return undefined;
  const own = elementClasses(node).find((c) => !isElementClass(c));
  if (own) return own;
  const props = propsOf(node);
  const computed = props?.['class']?.type === 'expr' || props?.['class:list']?.type === 'expr';
  return computed ? live?.find((c) => !isElementClass(c)) : undefined;
}

export function isDescendantOf(candidateParent: Node, id: string): boolean {
  const kids = childrenOf(candidateParent);
  if (!kids) return false;
  return !!findNodeById(kids, id) || candidateParent.id === id;
}

// Helper used only by isDescendantOf — mirrors the App.tsx findNodeById
export function findNodeById(nodes: Node[] | null | undefined, id: string): Node | null {
  if (!nodes) return null;
  for (const n of nodes) {
    if (n.id === id) return n;
    if (isParent(n) && Array.isArray(n.children)) {
      const found = findNodeById(n.children, id);
      if (found) return found;
    }
  }
  return null;
}

// The node whose children list holds `id` — null when it sits at the page root.
export function findParentNode(nodes: Node[], id: string): Node | null {
  for (const n of nodes) {
    const kids = childrenOf(n);
    if (!kids) continue;
    if (kids.some((c: Node) => c.id === id)) return n;
    const found: Node | null = findParentNode(kids, id);
    if (found) return found;
  }
  return null;
}

// The component (or layout) whose slots a node's `slot` attribute names,
// looking past those pass-through wrappers. Null when the node lands in a
// plain element or at the page root — nothing there reads a slot name.
export function slotHostOf(model: PageModel, id: string): Node | null {
  let node = findParentNode(model.nodes, id);
  while (node && SLOT_TRANSPARENT.has(node.kind)) {
    node = findParentNode(model.nodes, node.id);
  }
  return node && node.kind === "component" ? node : null;
}

// What a freshly opened component starts on: its <body> when it owns the
// document (a layout), otherwise the first thing its markup renders.
export function openingSelection(nodes: Node[] | null | undefined): Node | null {
  const list = Array.isArray(nodes) ? nodes : [];
  return findElementByTag(list, "body") || outermostNode(list);
}

// The outermost thing a page renders: its layout wrapper when it has one,
// otherwise the first real node.
export function outermostNode(nodes: Node[] | null | undefined): Node | null {
  const list = Array.isArray(nodes) ? nodes : [];
  return (
    list.find((n: Node) => n.kind === "element" || n.kind === "component") ||
    list[0] ||
    null
  );
}

// The loop variables in scope at a node: every enclosing map's item/index.
export function loopVarsAt(nodes: Node[], id: string): string[] {
  const vars: string[] = [];
  const walk = (list: Node[], scope: string[]): boolean => {
    for (const n of list) {
      if (n.id === id) {
        vars.push(...scope);
        return true;
      }
      if (isParent(n) && Array.isArray(n.children)) {
        const next =
          n.kind === "map"
            ? [
                ...scope,
                ...[
                  parseLoopHead(n.head)?.item,
                  parseLoopHead(n.head)?.index,
                ].filter((x): x is string => Boolean(x)),
              ]
            : scope;
        if (walk(n.children, next)) return true;
      }
    }
    return false;
  };
  walk(nodes, []);
  return [...new Set(vars)];
}

// Whether the props panel would offer this node a Content field — the rich
// inline editor over its words.
export function holdsInlineText(node: Node | null | undefined): boolean {
  if (!node || node.kind !== "element") return false;
  if (VOID_TAGS.has(String(node.name).toLowerCase())) return false;
  const kids = node.children;
  return isInlineOnly(kids) || !Array.isArray(kids) || kids.length === 0;
}

// Position (index trail) of a node in the tree. Parse regenerates ids, so
// restore after a disk reload walks this trail rather than the old id.
export function pathOfNode(
  nodes: Node[],
  id: string,
  trail: number[] = [],
): number[] | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n) continue;
    if (n.id === id) return [...trail, i];
    if (isParent(n) && Array.isArray(n.children)) {
      const p = pathOfNode(n.children, id, [...trail, i]);
      if (p) return p;
    }
  }
  return null;
}

export function nodeAtPath(
  nodes: Node[] | null | undefined,
  trail: number[],
): Node | null {
  let list: Node[] | null | undefined = nodes;
  let node: Node | null = null;
  for (const i of trail) {
    node = list?.[i] ?? null;
    if (!node) return null;
    list = childrenOf(node) || [];
  }
  return node;
}

// Previous tree + new tree + previous selected id → next selected id.
// `layout` and `frontmatter` are compositor sentinels, not tree nodes.
export function nextSelectedIdAfterReload(
  previous: Node[],
  next: Node[],
  previousSelectedId: string | null,
): string | null {
  if (previousSelectedId == null) return null;
  if (previousSelectedId === "layout" || previousSelectedId === "frontmatter") {
    return previousSelectedId;
  }
  const trail = pathOfNode(previous, previousSelectedId);
  if (!trail) return null;
  return nodeAtPath(next, trail)?.id ?? null;
}
