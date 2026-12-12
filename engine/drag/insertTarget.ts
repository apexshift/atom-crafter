import { canContainTag, VOID_TAGS } from '../schema/elementSchemas.js';
import type { PageModel } from '../../shared/domain/pageModel.ts';
import type { Insertable } from '../page/insertable.ts';
import { childrenOf, isParent, type Node, type Props } from '../page/node.js';

export type InsertItem =
  | { type: 'element'; tag: string }
  | { type: 'component'; name: string }
  | null
  | undefined;

export interface InsertPosition {
  parentId: string | null;
  index: number;
}

/** An insertable component, plus what it renders as — carried on the scanned
 * component but not (yet) part of `Insertable` itself. */
export type ComponentRenderInfo = Insertable & {
  renderTag?: { prop?: string; tag?: string };
};

// Where a new node goes: inside the selection when it accepts children,
// otherwise right after it; with no selection, at the end of the page.
//
// Lives here rather than in App.jsx because the rule is the whole answer to a
// question users ask constantly — "why did that land NEXT to the section
// instead of in it?" — and the answer turns on things no glance at the panel
// can confirm: what a component renders as, and whether it takes default slot
// content at all. A component that reads its slot itself rather than writing
// `<slot />` was reported as taking none, and every insert with one selected
// landed beside it.

/**
 * What a component renders as. Fixed for most (`<Section>` is a `<section>`);
 * decided by a prop for the ones that take a `tag` (`<Heading tag="h1">`), in
 * which case an instance's own value wins over the component's default.
 * Null when it can't be told — several possible tags, or no root element.
 */
export function tagOfComponent(
  comp: ComponentRenderInfo | null | undefined,
  node?: { props?: Props } | null
): string | null {
  const rt = comp?.renderTag;
  if (!rt) return null;
  if (rt.prop && node) {
    const set = node.props?.[rt.prop];
    const v = set && set.type === 'string' ? set.value : '';
    if (v) return v.toLowerCase();
  }
  return rt.tag || null;
}

const findNode = (nodes: Node[], id: string): Node | null => {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (isParent(node) && Array.isArray(node.children)) {
      const found = findNode(node.children, id);
      if (found) return found;
    }
  }
  return null;
};

interface ParentRef {
  parentId: string | null;
  index: number;
}

const findParentOf = (nodes: Node[], id: string, parentId: string | null = null): ParentRef | null => {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n) continue;
    if (n.id === id) return { parentId, index: i };
    if (isParent(n) && Array.isArray(n.children)) {
      const r = findParentOf(n.children, id, n.id);
      if (r) return r;
    }
  }
  return null;
};

/** Whether `n` can hold `childTag` (null when the tag can't be told). */
export function acceptsChildren(
  n: Node,
  childTag: string | null,
  insertables: Insertable[] | null | undefined
): boolean {
  if (n.id === 'layout') return true;
  if (n.kind === 'element') {
    const tag = String(n.name).toLowerCase();
    if (VOID_TAGS.has(tag)) return false;
    // A <p> inside an <h1> is invalid HTML the browser would reparent —
    // insert alongside instead of inside.
    return childTag ? canContainTag(tag, childTag) : true;
  }
  // A condition holds nothing itself — its branches do.
  if (n.kind === 'map' || n.kind === 'chunk-group' || n.kind === 'branch') return true;
  if (n.kind === 'component') {
    const comp = (insertables || []).find((c) => c.name === n.name);
    if (!(comp?.slots || []).includes('default')) return false;
    // …and what it renders as still has to be able to hold the child.
    const tag = tagOfComponent(comp, n);
    return tag && childTag ? canContainTag(tag, childTag) : true;
  }
  return false;
}

const isElement = (n: Node, tag: string) => n.kind === 'element' && String(n.name).toLowerCase() === tag;

const bodyOf = (n: Node): Node | null =>
  isElement(n, 'html') ? (childrenOf(n) ?? []).find((c) => isElement(c, 'body')) ?? null : null;

export function insertTargetFor(
  model: Pick<PageModel, 'nodes'>,
  selId: string | null | undefined,
  item: InsertItem,
  insertables: Insertable[] | null | undefined
): InsertPosition {
  // The tag being inserted. A component counts too: <Paragraph> renders a
  // <p>, and a <p> is no more allowed inside a heading for being wrapped
  // in a component. Unknown when the tag depends on values only the page
  // knows (`const Tag = isLink ? "a" : "button"`), and unknown means
  // allowed — a wrong refusal is worse than a wrong nesting.
  const childTag =
    item && item.type === 'element'
      ? item.tag
      : item && item.type === 'component'
        ? tagOfComponent((insertables || []).find((c) => c.name === item.name))
        : null;
  const accepts = (n: Node) => acceptsChildren(n, childTag, insertables);
  if (selId && selId !== 'frontmatter') {
    const found = findNode(model.nodes, selId);
    const sel = found ? bodyOf(found) ?? found : null;
    if (sel && accepts(sel)) {
      return { parentId: sel.id, index: childrenOf(sel)?.length ?? 0 };
    }
  }
  return siblingSlotAfter(model, selId, accepts);
}

/**
 * The tag a node in the tree renders as: an element's own, or what a
 * component renders as for this instance. Null when it can't be told
 * (text, expressions, unknown components) — and unknown means allowed.
 */
export function tagOfNode(n: Node, insertables: Insertable[] | null | undefined): string | null {
  if (n.kind === 'element') return String(n.name).toLowerCase();
  if (n.kind === 'component') {
    return tagOfComponent((insertables || []).find((c) => c.name === n.name), n);
  }
  return null;
}

/** Kinds that hold other nodes but render no tag of their own (#772). */
const TRANSPARENT_WRAPPER_KINDS = new Set(['map', 'cond', 'branch', 'chunk-group']);

/**
 * Tags a paste would put inside a host: the node's own tag, or — for a
 * loop/condition/chunk wrapper — every element/component tag found by
 * walking through nested wrappers. Empty when nothing tagged is known
 * (text-only body, unknown component): callers treat that like a null tag.
 */
export function renderedTagsOf(n: Node, insertables: Insertable[] | null | undefined): string[] {
  const own = tagOfNode(n, insertables);
  if (own) return [own];
  if (!TRANSPARENT_WRAPPER_KINDS.has(n.kind)) return [];
  const out: string[] = [];
  for (const child of childrenOf(n) || []) {
    out.push(...renderedTagsOf(child, insertables));
  }
  return out;
}

/** Whether `host` may take `pasted` inside it under the HTML content model. */
export function acceptsPastedNode(
  host: Node,
  pasted: Node,
  insertables: Insertable[] | null | undefined
): boolean {
  const tags = renderedTagsOf(pasted, insertables);
  if (tags.length === 0) return acceptsChildren(host, null, insertables);
  return tags.every((tag) => acceptsChildren(host, tag, insertables));
}

/**
 * Where a node goes when it can't go inside `selId`: just after it, climbing
 * out of any ancestor that can't legally hold it either (a <div> next to a
 * <span> inside a <p> still isn't valid, so it lands after the <p>). The end
 * of the page when there's no selection.
 */
export function siblingSlotAfter(
  model: Pick<PageModel, 'nodes'>,
  selId: string | null | undefined,
  accepts: (parent: Node) => boolean
): InsertPosition {
  if (selId && selId !== 'frontmatter') {
    let childId = selId;
    for (let depth = 0; depth < 50; depth++) {
      const fp = findParentOf(model.nodes, childId);
      if (!fp) break;
      if (fp.parentId === null) return { parentId: null, index: fp.index + 1 };
      const parent = findNode(model.nodes, fp.parentId);
      if (!parent || accepts(parent)) {
        return { parentId: fp.parentId, index: fp.index + 1 };
      }
      childId = fp.parentId;
    }
  }
  return pageEnd(model, accepts);
}

function pageEnd(model: Pick<PageModel, 'nodes'>, accepts: (parent: Node) => boolean): InsertPosition {
  const roots = model.nodes.filter((n) => n.kind === 'element' || n.kind === 'component');
  const root = roots.length === 1 ? roots[0] : null;
  const host = root ? bodyOf(root) ?? (root.kind === 'component' ? root : null) : null;
  if (host && accepts(host)) return { parentId: host.id, index: childrenOf(host)?.length ?? 0 };
  return { parentId: null, index: model.nodes.length };
}
