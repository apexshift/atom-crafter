// Page model types and synchronous mutations. Pure functions: no React, no IPC.
// Tree-walking helpers stay unexported; callers only see mutations and types.
//
// A mutation takes a PageModel, produces the next tree via Mutative, and
// returns a typed result. Toast signals and selection suggestions are data on
// that result — not side effects — so the hook that later owns history and
// save can apply them. Deliberate detaches (e.g. duplicate-with-new-ids) still
// use structuredClone.

import { noteIndexAbove, noteValue, selectionAfterDelete } from '../drag/treeSelection.js';
import { acceptsPastedNode, siblingSlotAfter } from '../drag/insertTarget.js';
import { keepsSlot } from '../component-model/slotAttr.js';
import { unusedDeclarations, withoutDeclarations, withStatements } from './frontmatterMove.js';
import { ASTRO_ASSETS, ASTRO_ASSETS_MODULE, PLACEHOLDER_PROPS } from '../asset/astroAssets.js';
import { getElementSchema, GLOBAL_ATTRS, VOID_TAGS } from '../schema/elementSchemas.js';
import { hasClass, withClass } from '../class/classAttr.js';
import {
  autoQueryName,
  markedQueries,
  namesInScope,
  QUERY_MARK,
  queriesInScope,
  removeMarkedQuery,
} from './dataSuggest.js';
import { producePageModel } from './pageModelProduce';
import type { PropValue } from '../../shared/domain/pageNode.ts';
import type { PageImport, PageModel } from '../../shared/domain/pageModel.ts';
import type { Insertable } from './insertable.ts';
import { childrenOf, hasProps, isParent, isTag, nameOf, propsOf, setTagKind, type Node } from './node';
import { renameElementClasses, withElementClassRules, type ElementClassRenames } from './elementClasses.ts';

declare function structuredClone<T>(value: T): T;

export type { Insertable };

export type Toast = { msg: string; kind: 'info' | 'error' | 'success' };

export type ShowToast = (msg: string, kind: Toast['kind']) => void;

export type EditorPageState = {
  editable: boolean;
  model?: PageModel;
  source?: string;
  reason?: string;
  dirty?: boolean;
  path?: string;
  digest?: string;
} | null;

// Mirrors electron/parse/astroParser.ts's PropValue: the parser stores exactly these
// four shapes and nothing else on a prop, so the renderer's copy is the same
// union. (The bindings panel's narrower `string | expr` view lives in
// src/panels/propBindings.tsx and is deliberately not this type.)
export type { PropValue };

// The page tree is the discriminated union in ./node — `kind` is the tag and
// each variant carries only its real fields.
export type { Node };

export type { PageImport, PageModel };

export type SetPropResult = { model: PageModel };
export type SetPropsResult = { model: PageModel };
export type RenamePropResult = { model: PageModel };
export type SetNodeTextResult = { model: PageModel };
export type SetCommentResult = { model: PageModel };
export type SetFrontmatterResult = { model: PageModel };
export type SetExtraFrontmatterResult = { model: PageModel };
export type MoveNodeResult = { model: PageModel; toast?: Toast };
export type RemoveNodeResult = { model: PageModel; toast?: Toast; suggestedNextId?: string };
export type DuplicateNodeResult = { model: PageModel; newNodeId: string; toast?: Toast };
export type ChangeNodeKindResult = { model: PageModel };
export type ChangeElementTagResult = { model: PageModel };
export type ToggleElseBranchResult = { model: PageModel };
export type SetNodeContentResult = { model: PageModel };
export type SetNodeInlineResult = { model: PageModel };
export type ChangeLayoutResult = { model: PageModel; toast?: Toast };
export type ChangeLayoutOptions = { declaredSlots?: readonly string[] };
export type InsertNodeResult = { model: PageModel; nodeId: string };
export type InsertComponentResult = { model: PageModel; nodeId: string };
export type InsertAstroAssetResult = { model: PageModel; nodeId: string };
export type ReplaceWithComponentResult = { model: PageModel; newNodeId: string };
export type ReplaceSubtreeResult = { model: PageModel };
export type PasteSubtreeResult = { model: PageModel; nodeId: string };
export type StripBindingsAtResult = { model: PageModel; removed: number; toast?: Toast };
export type AddClassResult = { model: PageModel; toast?: Toast };
export type SetSrcAssetPropResult = { model: PageModel };
export type RemoveDeadQueriesResult = { model: PageModel };
export type EnsureCollectionQueryResult = { model: PageModel; name: string };

export type ImportPaths = { relative?: string; srcRelative?: string };

export type InsertComponentOptions = {
  name: string;
  target: MoveTarget;
  importPaths?: ImportPaths | null;
  slots?: string[];
  slotText?: boolean;
  nodeId?: string;
};

export type InsertAstroAssetOptions = {
  name: string;
  target: MoveTarget;
  nodeId?: string;
};

export type ReplaceWithComponentOptions = {
  nodeId: string;
  name: string;
  props: string[];
  importPaths?: ImportPaths | null;
  newNodeId?: string;
};

export type PasteSubtreeOptions = {
  node: Node;
  selectedId?: string | null;
  resolvedImports?: { name: string; paths: ImportPaths }[];
  carriedImports?: PageImport[];
  statements?: { name?: string; statement: string }[];
  insertables?: Insertable[];
};

export type SetSrcAssetPropOptions = {
  nodeId: string;
  propName: string;
  paths: ImportPaths;
  withoutRoot: string;
};

export type LayoutChoice = {
  name: string;
  importPath: string;
  relativePath?: string;
} | null;

export type MoveTarget = {
  parentId?: string | null;
  index?: number;
  slot?: string | null;
} | null;

let idCounter = 1000;
export const newId = () => `c${idCounter++}`;

function usesPageScope(node: Node | null | undefined): boolean {
  if (!node || typeof node !== 'object') return false;
  if (['expr', 'cond', 'map', 'branch'].includes(node.kind)) return true;
  for (const value of Object.values(propsOf(node) || {})) {
    if (value && value.type === 'expr') return true;
  }
  return (childrenOf(node) || []).some(usesPageScope);
}

function pathOfNode(nodes: Node[], id: string, trail: number[] = []): number[] | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n) continue;
    if (n.id === id) return [...trail, i];
    const kids = childrenOf(n);
    if (kids) {
      const p = pathOfNode(kids, id, [...trail, i]);
      if (p) return p;
    }
  }
  return null;
}

function ancestorChain(nodes: Node[], id: string, trail: Node[] = []): Node[] | null {
  for (const node of nodes) {
    if (node.id === id) return [...trail, node];
    const kids = childrenOf(node);
    if (kids) {
      const r = ancestorChain(kids, id, [...trail, node]);
      if (r) return r;
    }
  }
  return null;
}

function nodeAtPath(nodes: Node[], trail: number[]): Node | null {
  let list: Node[] | null | undefined = nodes;
  let node: Node | null = null;
  for (const i of trail) {
    node = list?.[i] ?? null;
    if (!node) return null;
    list = childrenOf(node) || [];
  }
  return node;
}

function findElementByTag(nodes: Node[] | null | undefined, tag: string): Node | null {
  for (const n of nodes || []) {
    if (n.kind === 'element' && String(n.name).toLowerCase() === tag) return n;
    const kids = childrenOf(n);
    if (kids) {
      const found = findElementByTag(kids, tag);
      if (found) return found;
    }
  }
  return null;
}

function outermostNode(nodes: Node[] | null | undefined): Node | null {
  const list = Array.isArray(nodes) ? nodes : [];
  return list.find((n) => n.kind === 'element' || n.kind === 'component') || list[0] || null;
}

function openingSelection(nodes: Node[] | null | undefined): Node | null {
  const list = Array.isArray(nodes) ? nodes : [];
  return findElementByTag(list, 'body') || outermostNode(list);
}

function chooseImportPath(
  model: PageModel,
  paths: { relative?: string; srcRelative?: string }
): string | undefined {
  if (paths.srcRelative) {
    for (const imp of model.imports) {
      if (imp.path.startsWith('.')) continue;
      for (const marker of ['/components/', '/layouts/']) {
        const idx = imp.path.indexOf(marker);
        if (idx > 0) return imp.path.slice(0, idx + 1) + paths.srcRelative;
      }
    }
  }
  return paths.relative;
}

function findParentList(model: PageModel, id: string): { list: Node[]; index: number } | null {
  const search = (list: Node[]): { list: Node[]; index: number } | null => {
    const index = list.findIndex((n) => n.id === id);
    if (index !== -1) return { list, index };
    for (const node of list) {
      const kids = childrenOf(node);
      if (kids) {
        const found = search(kids);
        if (found) return found;
      }
    }
    return null;
  };
  return search(model.nodes);
}

// `services.map((service) => …)` — renaming `service` has to follow every
// reference below it, or the loop's own children stop compiling. Text-level
// rewriting, since the children hold code as strings.
const MAP_HEAD_RE = /^([\s\S]+?)\.map\(\s*\(\s*([\w$]+)\s*(?:,\s*([\w$]+)\s*)?\)\s*=>\s*\($/;

function splitMapHead(head: string | undefined) {
  const m = String(head).trim().match(MAP_HEAD_RE);
  const data = m?.[1];
  const item = m?.[2];
  if (!m || data === undefined || item === undefined) return null;
  return { data: data.trim(), item, index: m[3] || '' };
}

function parseLoopHead(head: string | undefined) {
  const m = String(head || '').match(
    /^([\s\S]*?)\.map\(\s*\(\s*([A-Za-z_$][\w$]*)\s*(?:,\s*([A-Za-z_$][\w$]*)\s*)?\)\s*=>\s*\($/
  );
  const data = m?.[1];
  const item = m?.[2];
  if (!m || data === undefined || item === undefined) return null;
  return { data: data.trim(), item, index: m[3] || '' };
}

const renameIdent = (code: unknown, from: string, to: string) =>
  String(code ?? '').replace(new RegExp(`(?<![.\\w$])${from}(?![\\w$])`, 'g'), to);

const renameInBraces = (text: unknown, from: string, to: string) =>
  String(text ?? '').replace(/\{([^{}]*)\}/g, (_, inner) => `{${renameIdent(inner, from, to)}}`);

function renameLoopVar(nodes: Node[], from: string, to: string) {
  for (const n of nodes) {
    if (n.kind === 'map') {
      const p = splitMapHead(n.head);
      if (p) {
        const data = renameIdent(p.data, from, to);
        if (data !== p.data) {
          n.head = `${data}.map((${p.item}${p.index ? `, ${p.index}` : ''}) => (`;
        }
        if (Array.isArray(n.body)) n.body = n.body.map((line) => renameIdent(line, from, to));
        if (p.item === from || p.index === from) continue;
      } else {
        n.head = renameIdent(n.head, from, to);
      }
    } else if (n.kind === 'expr') {
      n.value = renameIdent(n.value, from, to);
    } else if (n.kind === 'cond') {
      n.test = renameIdent(n.test, from, to);
    } else if (n.kind === 'text') {
      n.value = renameInBraces(n.value, from, to);
    }
    const props = propsOf(n);
    if (props) {
      for (const [key, v] of Object.entries(props)) {
        if (v?.type === 'expr') props[key] = { ...v, value: renameIdent(v.value, from, to) };
      }
    }
    const kids = childrenOf(n);
    if (kids) renameLoopVar(kids, from, to);
  }
}

// Whether `expr` reads from the variable `v` (`service`, `service.tags`) —
// not merely contains its letters (`services`, `x.service`).
const readsVar = (expr: unknown, v: string) =>
  new RegExp(`(^|[^\\w$.])${v}\\b`).test(String(expr || ''));

// Switching a loop's data source orphans any loop beneath it that reads from
// the item. Those loops are repointed at an empty array: still valid code,
// renders nothing, and the child markup is preserved for re-pointing by hand.
function disconnectDependentLoops(list: Node[] | null | undefined, vars: string[]) {
  for (const n of list || []) {
    if (!isParent(n) || !Array.isArray(n.children)) continue;
    if (n.kind === 'map') {
      const h = parseLoopHead(n.head);
      if (h && vars.some((v) => readsVar(h.data, v))) {
        n.head = `[].map((${h.item}${h.index ? `, ${h.index}` : ''}) => (`;
      }
      // eslint-disable-next-line local/no-unvalidated-assertion
      const shadowed = new Set([h?.item, h?.index].filter(Boolean) as string[]);
      const rest = vars.filter((v) => !shadowed.has(v));
      if (rest.length) disconnectDependentLoops(n.children, rest);
    } else if (n.kind === 'cond') {
      if (vars.some((v) => readsVar(n.test, v))) n.test = 'false';
      disconnectDependentLoops(n.children, vars);
    } else {
      disconnectDependentLoops(n.children, vars);
    }
  }
}

function findNodeById(nodes: Node[] | null | undefined, id: string): Node | null {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    const kids = childrenOf(node);
    if (kids) {
      const found = findNodeById(kids, id);
      if (found) return found;
    }
  }
  return null;
}

export function setProp(
  model: PageModel,
  nodeId: string,
  propName: string,
  value: PropValue | undefined
): SetPropResult {
  return {
    model: producePageModel(model, (draft) => {
      const node = findNodeById(draft.nodes, nodeId);
      if (!node || !hasProps(node)) return;
      if (!node.props) node.props = {};
      if (value === undefined) delete node.props[propName];
      else node.props[propName] = value;
    }),
  };
}

export function setNodesHidden(
  model: PageModel,
  nodeIds: readonly string[],
  hidden: boolean,
): { model: PageModel } {
  const value: PropValue | undefined = hidden ? { type: 'bare' } : undefined;
  const ids = [...new Set(nodeIds.filter((id) => id !== ''))];
  if (ids.length === 0) return { model };
  return {
    model: producePageModel(model, (draft) => {
      for (const id of ids) {
        const node = findNodeById(draft.nodes, id);
        if (!node || !hasProps(node)) continue;
        if (!node.props) node.props = {};
        if (value === undefined) delete node.props['hidden'];
        else node.props['hidden'] = value;
      }
    }),
  };
}

export function setProps(
  model: PageModel,
  nodeId: string,
  patch: Record<string, PropValue | undefined>
): SetPropsResult {
  return {
    model: producePageModel(model, (draft) => {
      const node = findNodeById(draft.nodes, nodeId);
      if (!node || !hasProps(node)) return;
      if (!node.props) node.props = {};
      for (const [name, value] of Object.entries(patch)) {
        if (value === undefined) delete node.props[name];
        else node.props[name] = value;
      }
    }),
  };
}

export function renameProp(
  model: PageModel,
  nodeId: string,
  oldName: string,
  newName: string
): RenamePropResult {
  return {
    model: producePageModel(model, (draft) => {
      const node = findNodeById(draft.nodes, nodeId);
      if (!node || !hasProps(node) || !node.props || !(oldName in node.props)) return;
      if (!newName || newName === oldName) return;
      const renamed: Record<string, PropValue | undefined> = {};
      for (const [k, v] of Object.entries(node.props)) {
        if (k === oldName) renamed[newName] = v;
        else if (k !== newName) renamed[k] = v;
      }
      node.props = renamed;
    }),
  };
}

export function setNodeText(
  model: PageModel,
  nodeId: string,
  value: string,
  renames?: { from: string; to: string }[]
): SetNodeTextResult {
  return {
    model: producePageModel(model, (draft) => {
      const node = findNodeById(draft.nodes, nodeId);
      if (!node) return;
      if (node.kind === 'map') {
        const prev = parseLoopHead(node.head);
        node.head = value;
        for (const { from, to } of renames || []) {
          if (from && to && from !== to) renameLoopVar(node.children || [], from, to);
        }
        const parsed = parseLoopHead(value);
        if (prev && parsed && prev.data !== parsed.data) {
          const vars = [parsed.item, parsed.index].filter(Boolean);
          if (vars.length) disconnectDependentLoops(node.children || [], vars);
        }
      } else if (node.kind === 'cond') {
        node.test = value;
      } else if (node.kind === 'raw') {
        node.inner = value;
      } else if (node.kind === 'text' || node.kind === 'expr' || node.kind === 'comment') {
        node.value = value;
      }
    }),
  };
}

function safeCommentBody(text: string, jsx: boolean): string {
  if (jsx) return text.replaceAll('*/', '* /');
  return text.replaceAll('-->', '- ->');
}

export function setComment(model: PageModel, nodeId: string, text: string): SetCommentResult {
  return {
    model: producePageModel(model, (draft) => {
      const found = findParentList(draft, nodeId);
      if (!found) return;
      const { list, index } = found;
      const prev = index > 0 ? list[index - 1] : null;
      const existing = prev && prev.kind === 'comment' ? prev : null;
      const jsx = existing ? existing.jsx === true : true;
      const body = safeCommentBody(String(text ?? '').trim(), jsx);
      if (!body) {
        if (existing) list.splice(index - 1, 1);
        return;
      }
      const value = noteValue(existing?.value, body);
      if (value == null) return;
      if (existing) existing.value = value;
      else list.splice(index, 0, { id: newId(), kind: 'comment', value, jsx: true });
    }),
  };
}

const DEFAULT_IMPORT_RE = /import\s+(\w+)\s+from\s+(['"])([^'"]+)\2;?/g;
const NAMED_IMPORT_RE = /import\s*\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2;?/g;

export function setFrontmatter(model: PageModel, code: string): SetFrontmatterResult {
  return {
    model: producePageModel(model, (draft) => {
      const withPos: Array<{ imp: PageImport; at: number }> = [];
      const cuts: Array<[number, number]> = [];
      let m: RegExpExecArray | null;

      DEFAULT_IMPORT_RE.lastIndex = 0;
      while ((m = DEFAULT_IMPORT_RE.exec(code)) !== null) {
        const [, name, quote, path] = m;
        if (!name || !path || !quote) continue;
        withPos.push({ imp: { name, path, quote }, at: m.index });
        cuts.push([m.index, m.index + m[0].length]);
      }

      NAMED_IMPORT_RE.lastIndex = 0;
      while ((m = NAMED_IMPORT_RE.exec(code)) !== null) {
        // `import type { … }` — type-only block; leave it in extraFrontmatter
        if (/import\s+type\s*\{/.test(m[0])) continue;
        const [, namedBody, quote, path] = m;
        if (!namedBody || !path || !quote) continue;
        const specs = namedBody.split(',').map((s) => s.trim()).filter(Boolean);
        for (const spec of specs) {
          const typeOnly = /^type\s/.test(spec);
          const parts = spec.replace(/^type\s+/, '').split(/\s+as\s+/).map((s) => s.trim());
          const imported = parts[0];
          const local = parts[1];
          if (!imported) continue;
          withPos.push({
            imp: { name: local || imported, imported, path, quote, named: true, ...(typeOnly ? { typeOnly: true } : {}) },
            at: m.index,
          });
        }
        cuts.push([m.index, m.index + m[0].length]);
      }

      withPos.sort((a, b) => a.at - b.at);
      cuts.sort((a, b) => a[0] - b[0]);

      // Remove matched import lines from the source to obtain extraFrontmatter.
      let extra = code;
      let offset = 0;
      for (const [start, end] of cuts) {
        const s = start - offset;
        const e = end - offset;
        const trailingNl = extra[e] === '\n' ? 1 : 0;
        extra = extra.slice(0, s) + extra.slice(e + trailingNl);
        offset += e + trailingNl - s;
      }

      draft.imports = withPos.map((x) => x.imp);
      draft.extraFrontmatter = extra.trim();
    }),
  };
}

export function setExtraFrontmatter(model: PageModel, code: string): SetExtraFrontmatterResult {
  return {
    model: producePageModel(model, (draft) => {
      draft.extraFrontmatter = code;
    }),
  };
}

function childrenOfId(nodes: Node[], id: string): Node[] | null | undefined {
  const parent = findNodeById(nodes, id);
  return parent ? childrenOf(parent) : undefined;
}

function isDescendantOf(candidateParent: Node, id: string): boolean {
  const kids = childrenOf(candidateParent);
  if (!kids) return false;
  return !!findNodeById(kids, id) || candidateParent.id === id;
}

const SLOT_TRANSPARENT = new Set(['map', 'cond', 'branch', 'chunk-group']);

function findParentNode(nodes: Node[], id: string): Node | null {
  for (const n of nodes) {
    const kids = childrenOf(n);
    if (!kids) continue;
    if (kids.some((c) => c.id === id)) return n;
    const found = findParentNode(kids, id);
    if (found) return found;
  }
  return null;
}

function slotHostOf(model: PageModel, id: string): Node | null {
  let node = findParentNode(model.nodes, id);
  while (node && SLOT_TRANSPARENT.has(node.kind)) {
    node = findParentNode(model.nodes, node.id);
  }
  return node && node.kind === 'component' ? node : null;
}

function definitionOf(model: PageModel, node: Node, insertables: Insertable[]) {
  const name = nameOf(node);
  const byName = insertables.find((c) => c.name === name);
  if (byName) return byName;
  const imp = (model.imports || []).find((i) => i.name === name);
  const base = imp?.path.split('/').pop()?.replace(/\.astro$/i, '');
  return (base && insertables.find((c) => c.name === base)) || null;
}

function loopVarsAt(nodes: Node[], id: string): string[] {
  const vars: string[] = [];
  const walk = (list: Node[], scope: string[]): boolean => {
    for (const n of list) {
      if (n.id === id) {
        vars.push(...scope);
        return true;
      }
      const kids = childrenOf(n);
      if (kids) {
        const next =
          n.kind === 'map'
            // eslint-disable-next-line local/no-unvalidated-assertion
            ? [...scope, ...[parseLoopHead(n.head)?.item, parseLoopHead(n.head)?.index].filter(Boolean) as string[]]
            : scope;
        if (walk(kids, next)) return true;
      }
    }
    return false;
  };
  walk(nodes, []);
  return [...new Set(vars)];
}

// Moving or pasting a node out of its loop leaves its bindings pointing at a
// variable that no longer exists — `{service.text}` becomes a hard
// ReferenceError that blanks the whole page. Replace exactly those bindings.
const UNBOUND_TEXT = 'content';

function stripLostBindings(node: Node, vars: string[]): number {
  if (!vars.length) return 0;
  let removed = 0;
  const walk = (n: Node) => {
    const props = propsOf(n);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v?.type === 'expr' && vars.some((x) => readsVar(v.value, x))) {
          delete props[k];
          removed++;
        }
      }
    }
    if (n.kind === 'expr' && vars.some((x) => readsVar(n.value, x))) {
      removed++;
      // An expr and a text share every field but the tag: retag in place so
      // the moved node keeps its identity in the draft.
      Object.assign(n, { kind: 'text', value: UNBOUND_TEXT });
      return;
    }
    if (n.kind === 'text' && n.value?.includes('{')) {
      const next = n.value.replace(/\{([^{}]*)\}/g, (whole, inner) =>
        vars.some((x) => readsVar(inner, x)) ? UNBOUND_TEXT : whole
      );
      if (next !== n.value) {
        removed++;
        n.value = next;
      }
    }
    if (n.kind === 'map') {
      const h = parseLoopHead(n.head);
      if (h && vars.some((x) => readsVar(h.data, x))) {
        n.head = `[].map((${h.item}${h.index ? `, ${h.index}` : ''}) => (`;
        removed++;
      }
      if (Array.isArray(n.body)) {
        n.body = n.body.map((line) => {
          if (!vars.some((x) => readsVar(line, x))) return line;
          const decl = line.match(/^((?:const|let)\s+[^=]+=\s*)/);
          if (!decl) return line;
          removed++;
          return `${decl[1]}'${UNBOUND_TEXT}';`;
        });
      }
    }
    if (n.kind === 'cond' && vars.some((x) => readsVar(n.test, x))) {
      n.test = 'false';
      removed++;
    }
    childrenOf(n)?.forEach(walk);
  };
  walk(node);
  return removed;
}

function applyTargetSlot(node: Node, target: MoveTarget): void {
  const props = propsOf(node);
  if (!props || !target || !Object.prototype.hasOwnProperty.call(target, 'slot')) return;
  const nextSlot = target.slot;
  if (!nextSlot || nextSlot === 'default') delete props['slot'];
  else props['slot'] = { type: 'string', value: nextSlot };
}

function insertIntoModel(model: PageModel, node: Node, target: MoveTarget) {
  if (!target || target.parentId == null) {
    const index = target ? Math.min(target.index ?? model.nodes.length, model.nodes.length) : model.nodes.length;
    model.nodes.splice(index, 0, node);
    applyTargetSlot(node, target);
    return;
  }
  const parent = findNodeById(model.nodes, target.parentId);
  if (!parent || !isParent(parent)) {
    model.nodes.push(node);
    applyTargetSlot(node, target);
    return;
  }
  if (!Array.isArray(parent.children)) parent.children = [];
  const index = Math.min(target.index ?? parent.children.length, parent.children.length);
  parent.children.splice(index, 0, node);
  applyTargetSlot(node, target);
}

// Take the node's note with it. `slot` is a word addressed to the component
// the node sat inside (src/slotAttr.js). Left a loop? Anything still reading
// its item would throw — those bindings come back as a toast, not a call.
export function moveNode(
  model: PageModel,
  nodeId: string,
  target: MoveTarget,
  insertables: Insertable[]
): MoveNodeResult {
  let toast: Toast | undefined;
  const next = producePageModel(model, (draft) => {
    const found = findParentList(draft, nodeId);
    if (!found) return;
    const node = found.list[found.index];
    if (!node) return;

    if (target?.parentId) {
      if (target.parentId === nodeId) return;
      if (isDescendantOf(node, target.parentId)) return;
    }

    const sameList =
      (target?.parentId == null && found.list === draft.nodes) ||
      (target?.parentId != null &&
        childrenOfId(draft.nodes, target.parentId) === found.list);

    const before = loopVarsAt(draft.nodes, nodeId);

    const noteAt = noteIndexAbove(found.list, found.index);
    const note = noteAt === -1 ? null : found.list[noteAt];
    const removeAt = note ? noteAt : found.index;
    const removedCount = note ? 2 : 1;

    found.list.splice(removeAt, removedCount);
    let index = target?.index ?? Number.MAX_SAFE_INTEGER;
    if (sameList && index > removeAt) {
      index = Math.max(removeAt, index - removedCount);
    }
    insertIntoModel(draft, node, target ? { ...target, index } : null);
    if (note) {
      const landed = findParentList(draft, nodeId);
      if (landed) landed.list.splice(landed.index, 0, note);
    }

    if (!(target && Object.prototype.hasOwnProperty.call(target, 'slot'))) {
      const props = propsOf(node);
      const slot = props?.['slot'];
      const slotName = slot?.type === 'string' ? String(slot.value) : null;
      if (props && slotName) {
        const host = slotHostOf(draft, nodeId);
        const definition = host ? definitionOf(draft, host, insertables) : null;
        if (!keepsSlot({ slotName, host, definition })) delete props['slot'];
      }
    }

    const after = loopVarsAt(draft.nodes, nodeId);
    const lost = before.filter((v) => !after.includes(v));
    const removed = stripLostBindings(node, lost);
    if (removed) {
      toast = {
        msg: `Removed ${removed} binding${removed === 1 ? '' : 's'} that referenced ${lost.join(', ')}.`,
        kind: 'info',
      };
    }
  });
  return { model: next, ...(toast ? { toast } : {}) };
}

function collectUsedNames(model: PageModel) {
  const used = new Set<string>();
  const walk = (list: Node[]) => {
    for (const node of list) {
      const name = nameOf(node);
      if (name) used.add(name);
      const kids = childrenOf(node);
      if (kids) walk(kids);
    }
  };
  walk(model.nodes);
  return used;
}

function stripComments(code: string) {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
}

function codeText(model: PageModel) {
  const parts = [stripComments(model.extraFrontmatter || '')];
  const walk = (list: Node[]) => {
    for (const node of list) {
      if (node.kind === 'expr' || node.kind === 'raw-line') parts.push(node.value || '');
      if (node.kind === 'map') parts.push(node.head || '');
      if (node.kind === 'cond') parts.push(node.test || '');
      for (const v of Object.values(propsOf(node) || {})) {
        if (v && (v.type === 'expr' || v.type === 'spread')) parts.push(String(v.value ?? ''));
      }
      const kids = childrenOf(node);
      if (kids) walk(kids);
    }
  };
  walk(model.nodes);
  return parts.join('\n');
}

const COMPONENT_IMPORT_RE = /\.(astro|jsx|tsx|vue|svelte)$/i;
const ASSET_IMPORT_RE = /\.(png|jpe?g|gif|webp|avif|svg)$/i;

function prunableImport(i: PageImport) {
  return (
    COMPONENT_IMPORT_RE.test(i.path) ||
    ASSET_IMPORT_RE.test(i.path) ||
    i.path === ASTRO_ASSETS_MODULE
  );
}

function pruneImports(model: PageModel) {
  const used = collectUsedNames(model);
  const code = codeText(model);
  const mentioned = (name: string) =>
    new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(code);
  model.imports = model.imports.filter(
    (i) => !prunableImport(i) || used.has(i.name) || mentioned(i.name)
  );
}

// The code the deleted markup was the only reader of goes with it. Dropped
// declaration names return as toast data rather than a side-channel ref.
export function removeNode(model: PageModel, nodeId: string): RemoveNodeResult {
  const target = findNodeById(model.nodes, nodeId);
  if (target?.kind === 'chunk-group') {
    return {
      model,
      toast: {
        msg: 'This section comes from the page frontmatter — remove it from the code instead.',
        kind: 'error',
      },
    };
  }
  const suggestedNextId = selectionAfterDelete(model, nodeId) ?? undefined;
  let toast: Toast | undefined;
  const next = producePageModel(model, (draft) => {
    const found = findParentList(draft, nodeId);
    if (found) {
      const noteAt = noteIndexAbove(found.list, found.index);
      if (noteAt === -1) found.list.splice(found.index, 1);
      else found.list.splice(noteAt, 2);
    }
    pruneImports(draft);
    const dead = unusedDeclarations(draft);
    if (dead.length) {
      draft.extraFrontmatter = withoutDeclarations(
        draft.extraFrontmatter,
        dead.map((d: { name: string }) => d.name)
      );
      const names = dead.map((d: { name: string }) => d.name);
      toast = {
        msg: `Also removed ${names.map((n: string) => `\`${n}\``).join(', ')} from the frontmatter — nothing was reading ${names.length === 1 ? 'it' : 'them'} any more.`,
        kind: 'info',
      };
    }
  });
  return { model: next, ...(suggestedNextId !== undefined ? { suggestedNextId } : {}), ...(toast ? { toast } : {}) };
}

export function removeNodes(
  model: PageModel,
  nodeIds: readonly string[],
): { model: PageModel; toast?: Toast } {
  const wanted = new Set(nodeIds.filter((id) => id !== ''));
  const covered = new Set<string>();
  for (const id of wanted) {
    if (!findNodeById(model.nodes, id)) {
      covered.add(id);
      continue;
    }
    let parent = findParentNode(model.nodes, id);
    while (parent) {
      if (wanted.has(parent.id)) {
        covered.add(id);
        break;
      }
      parent = findParentNode(model.nodes, parent.id);
    }
  }
  const targets = [...wanted].filter((id) => !covered.has(id));
  const removable = targets.filter((id) => findNodeById(model.nodes, id)?.kind !== 'chunk-group');
  if (removable.length === 0) {
    if (targets.length > 0) {
      return {
        model,
        toast: {
          msg: 'This section comes from the page frontmatter — remove it from the code instead.',
          kind: 'error',
        },
      };
    }
    return { model };
  }
  let toast: Toast | undefined;
  const next = producePageModel(model, (draft) => {
    for (const id of removable) {
      const found = findParentList(draft, id);
      if (!found) continue;
      const noteAt = noteIndexAbove(found.list, found.index);
      if (noteAt === -1) found.list.splice(found.index, 1);
      else found.list.splice(noteAt, 2);
    }
    pruneImports(draft);
    const dead = unusedDeclarations(draft);
    if (dead.length) {
      draft.extraFrontmatter = withoutDeclarations(
        draft.extraFrontmatter,
        dead.map((d: { name: string }) => d.name),
      );
      const names = dead.map((d: { name: string }) => d.name);
      toast = {
        msg: `Also removed ${names.map((n: string) => `\`${n}\``).join(', ')} from the frontmatter — nothing was reading ${names.length === 1 ? 'it' : 'them'} any more.`,
        kind: 'info',
      };
    }
  });
  return { model: next, ...(toast ? { toast } : {}) };
}

export function cloneWithNewIds(node: Node, renames: ElementClassRenames = new Map()): Node {
  const clone = structuredClone(node);
  const walk = (n: Node) => {
    n.id = newId();
    renameElementClasses(n, renames);
    childrenOf(n)?.forEach(walk);
  };
  walk(clone);
  return clone;
}

export function duplicateNode(
  model: PageModel,
  nodeId: string,
  renames: ElementClassRenames = new Map(),
): DuplicateNodeResult {
  const src = findNodeById(model.nodes, nodeId);
  if (!src) return { model, newNodeId: nodeId };
  if (src.kind === 'chunk-group' || (isTag(src) && src.chunkFile)) {
    return {
      model,
      newNodeId: nodeId,
      toast: {
        msg: 'Chunk sections are defined in the page frontmatter and cannot be duplicated here.',
        kind: 'error',
      },
    };
  }
  // Deliberate detach: duplicate must not share identity with the source.
  const clone = cloneWithNewIds(src, renames);
  const next = producePageModel(model, (draft) => {
    const found = findParentList(draft, nodeId);
    if (!found) return;
    found.list.splice(found.index + 1, 0, clone);
  });
  return { model: withElementClassRules(next, renames), newNodeId: clone.id };
}


function schemaNames(tag: string | undefined): Set<string> {
  // eslint-disable-next-line local/no-unvalidated-assertion
  return new Set((getElementSchema(tag) as { name: string }[]).map((f) => f.name));
}

function dropInvalidAttrs(node: Node, oldNames: Set<string>, newNames: Set<string>) {
  const props = propsOf(node);
  if (!props) return;
  for (const attr of Object.keys(props)) {
    if (
      oldNames.has(attr) &&
      !newNames.has(attr) &&
      !GLOBAL_ATTRS.has(attr) &&
      !/^(data-|aria-)/.test(attr)
    ) {
      delete props[attr];
    }
  }
}

// Switches a plain element's tag. Attributes that belonged to the old tag's
// built-in schema but aren't valid for the new one are dropped; global,
// data-* and aria-* attributes and anything custom stay.
export function changeElementTag(
  model: PageModel,
  nodeId: string,
  newTag: string
): ChangeElementTagResult {
  const tag = String(newTag || '').trim().toLowerCase();
  return {
    model: producePageModel(model, (draft) => {
      if (!/^[a-z][a-z0-9-]*$/.test(tag)) return;
      const node = findNodeById(draft.nodes, nodeId);
      if (!node || !isTag(node) || node.name === tag) return;
      const wasComponent = node.kind !== 'element';
      const oldNames = wasComponent
        ? new Set(Object.keys(node.props || {}))
        : schemaNames(node.name);
      if (wasComponent) {
        setTagKind(node, 'element');
        delete node.astroAsset;
        delete node.dynamicTag;
      }
      const newNames = schemaNames(tag);
      dropInvalidAttrs(node, oldNames, newNames);
      node.name = tag;
      if (VOID_TAGS.has(tag)) node.children = null;
      else if (node.children === null) node.children = [];
      pruneImports(draft);
    }),
  };
}

export function changeNodeKind(
  model: PageModel,
  nodeId: string,
  newTag: string,
  insertables: Insertable[],
  options?: { importPath?: string }
): ChangeNodeKindResult {
  const name = String(newTag || '').trim();
  return {
    model: producePageModel(model, (draft) => {
      if (!/^[A-Z][\w$]*$/.test(name)) return;
      const already = (draft.imports || []).some((i) => i.name === name);
      const comp = insertables.find((c) => c.name === name);
      const asset = ASTRO_ASSETS.some((a: { name: string }) => a.name === name);
      if (!already && !comp && !asset) return;
      const node = findNodeById(draft.nodes, nodeId);
      if (!node || !isTag(node) || node.name === name) return;
      if (!draft.imports.some((i) => i.name === name)) {
        const importPath =
          options?.importPath ?? chooseImportPath(draft, comp?.path ? { relative: comp.path } : {}) ?? comp?.path;
        if (importPath) draft.imports.push({ name, path: importPath });
        else if (asset) {
          draft.imports.push({ name, imported: name, path: ASTRO_ASSETS_MODULE, named: true });
        }
      }
      if (node.kind === 'element') {
        dropInvalidAttrs(node, schemaNames(node.name), new Set());
      }
      setTagKind(node, 'component');
      node.name = name;
      delete node.dynamicTag;
      if (asset) node.astroAsset = true;
      else delete node.astroAsset;
      if (node.children === null) node.children = [];
      pruneImports(draft);
    }),
  };
}

// Adds or removes a condition's else branch. Removing keeps the markup that
// was in it — it moves to the then branch rather than being deleted.
export function toggleElseBranch(
  model: PageModel,
  nodeId: string,
  want: boolean
): ToggleElseBranchResult {
  return {
    model: producePageModel(model, (draft) => {
      const node = findNodeById(draft.nodes, nodeId);
      if (!node || node.kind !== 'cond') return;
      const kids = node.children || (node.children = []);
      if (!kids[0]) kids[0] = { id: newId(), kind: 'branch', name: 'then', children: [] };
      if (want && kids.length < 2) {
        kids[1] = { id: newId(), kind: 'branch', name: 'else', children: [] };
        node.op = '?';
      } else if (!want && kids.length > 1) {
        const rescued = childrenOf(kids[1]) || [];
        kids.length = 1;
        const then = kids[0];
        if (isParent(then)) then.children = [...(then.children || []), ...rescued];
        node.op = '&&';
      }
    }),
  };
}

export function setNodeContent(
  model: PageModel,
  nodeId: string,
  value: string,
  textSlot?: number
): SetNodeContentResult {
  return {
    model: producePageModel(model, (draft) => {
      const node = findNodeById(draft.nodes, nodeId);
      if (!node || !isParent(node)) return;
      if (!Array.isArray(node.children)) node.children = [];
      const at = node.children.findIndex((c) => c.kind === 'text');
      const textKid = node.children[at];
      if (at !== -1 && !value) {
        node.children.splice(at, 1);
      } else if (textKid?.kind === 'text') {
        textKid.value = value;
      } else if (value) {
        const idx =
          Number.isInteger(textSlot) && (textSlot as number) <= node.children.length
            ? (textSlot as number)
            : node.children.length;
        node.children.splice(idx, 0, { id: newId(), kind: 'text', value });
      }
    }),
  };
}

export function setNodeInline(model: PageModel, nodeId: string, kids: Node[]): SetNodeInlineResult {
  const withIds = (list: Node[]): Node[] =>
    list.map((n) => {
      const kids = childrenOf(n);
      return isParent(n) && kids ? { ...n, id: newId(), children: withIds(kids) } : { ...n, id: newId() };
    });
  return {
    model: producePageModel(model, (draft) => {
      const node = findNodeById(draft.nodes, nodeId);
      if (!node || !isParent(node)) return;
      node.children = withIds(kids);
    }),
  };
}

function withLayoutField(frontmatter: string | undefined, layoutPath: string | null) {
  const fm = frontmatter ?? '';
  if (/^[ \t]*layout[ \t]*:/m.test(fm)) {
    return layoutPath
      ? fm.replace(/^[ \t]*layout[ \t]*:.*$/m, `layout: ${layoutPath}`)
      : fm.replace(/^[ \t]*layout[ \t]*:.*(\n|$)/m, '');
  }
  if (!layoutPath) return fm;
  return fm ? `layout: ${layoutPath}\n${fm}` : `layout: ${layoutPath}`;
}

function slotKeyOf(node: Node): string {
  const slot = propsOf(node)?.['slot'];
  if (slot?.type === 'string' && typeof slot.value === 'string' && slot.value) return slot.value;
  return 'default';
}

function stripSlot(node: Node): void {
  if (!hasProps(node) || !node.props) return;
  delete node.props['slot'];
}

function undeclaredSlotNotice(layoutName: string, count: number): Toast | undefined {
  if (count <= 0) return undefined;
  const msg =
    count === 1
      ? `1 element is in a slot ${layoutName} doesn't have`
      : `${count} elements are in slots ${layoutName} doesn't have`;
  return { msg, kind: 'info' };
}

function countUndeclaredSlots(kids: readonly Node[], declaredSlots: readonly string[]): number {
  const declared = new Set(declaredSlots);
  return kids.reduce((n, child) => (declared.has(slotKeyOf(child)) ? n : n + 1), 0);
}

export function changeLayout(
  model: PageModel,
  layout: LayoutChoice,
  options: ChangeLayoutOptions = {},
): ChangeLayoutResult {
  let toast: Toast | undefined;
  const next = producePageModel(model, (draft) => {
    if (draft.format === 'md' || draft.format === 'mdx') {
      const rel = layout ? layout.relativePath ?? layout.importPath : null;
      draft.extraFrontmatter = withLayoutField(draft.extraFrontmatter, rel);
      draft.layoutPath = rel;
      if (!layout) toast = { msg: 'Removed layout', kind: 'info' };
      return;
    }
    if (!layout) {
      const found = findParentList(draft, 'layout');
      if (found) {
        const node = found.list[found.index];
        const kids = childrenOf(node) || [];
        kids.forEach(stripSlot);
        found.list.splice(found.index, 1, ...kids);
        toast = { msg: 'Removed layout', kind: 'info' };
      }
      pruneImports(draft);
      return;
    }
    const existing = findNodeById(draft.nodes, 'layout');
    if (existing) {
      if (isTag(existing) && existing.name === layout.name) return;
      if (isTag(existing)) existing.name = layout.name;
    } else {
      draft.nodes = [
        { id: 'layout', kind: 'component', name: layout.name, props: {}, children: draft.nodes },
      ];
    }
    if (!draft.imports.some((i) => i.name === layout.name)) {
      draft.imports.push({ name: layout.name, path: layout.importPath });
    }
    pruneImports(draft);
    const host = findNodeById(draft.nodes, 'layout');
    const kids = host ? childrenOf(host) || [] : [];
    if (options.declaredSlots) {
      toast = undeclaredSlotNotice(layout.name, countUndeclaredSlots(kids, options.declaredSlots));
    }
  });
  return { model: next, ...(toast ? { toast } : {}) };
}

// Whether a paste onto `host` lands inside it. Same content-model rule as
// inserting: an <h2> pasted onto an <h2> goes beside it, since the browser
// would split the nested heading and the canvas would stop matching the
// model (#760). A loop/condition wrapper has no tag of its own — what it
// *renders* is checked instead (#772). Unlike inserting, a condition or loop
// selection takes the paste as a sibling.
function pasteLandsInside(host: Node, pasted: Node, insertables: Insertable[]): boolean {
  if (host.kind !== 'element' && host.kind !== 'component' && host.id !== 'layout') return false;
  return acceptsPastedNode(host, pasted, insertables);
}

export function insertNode(model: PageModel, node: Node, target: MoveTarget): InsertNodeResult {
  return {
    model: producePageModel(model, (draft) => {
      insertIntoModel(draft, node, target);
    }),
    nodeId: node.id,
  };
}

export function insertComponent(
  model: PageModel,
  options: InsertComponentOptions
): InsertComponentResult {
  const id = options.nodeId || newId();
  const takesText = (options.slots || []).includes('default') && !!options.slotText;
  return {
    model: producePageModel(model, (draft) => {
      if (!draft.imports.some((i) => i.name === options.name)) {
        draft.imports.push({
          name: options.name,
          // eslint-disable-next-line local/no-unvalidated-assertion
          path: chooseImportPath(draft, options.importPaths || {}) as string,
        });
      }
      const node: Node = {
        id,
        kind: 'component',
        name: options.name,
        props: {},
        children: takesText ? [{ id: newId(), kind: 'text', value: 'Text' }] : null,
      };
      insertIntoModel(draft, node, options.target);
    }),
    nodeId: id,
  };
}

export function insertAstroAsset(
  model: PageModel,
  options: InsertAstroAssetOptions
): InsertAstroAssetResult {
  const id = options.nodeId || newId();
  return {
    model: producePageModel(model, (draft) => {
      if (!draft.imports.some((i) => i.name === options.name && !i.typeOnly)) {
        draft.imports.push({
          name: options.name,
          imported: options.name,
          path: ASTRO_ASSETS_MODULE,
          named: true,
        });
      }
      insertIntoModel(
        draft,
        {
          id,
          kind: 'component',
          name: options.name,
          props: { ...PLACEHOLDER_PROPS },
          children: null,
        },
        options.target
      );
    }),
    nodeId: id,
  };
}


export function replaceWithComponent(
  model: PageModel,
  options: ReplaceWithComponentOptions
): ReplaceWithComponentResult {
  const id = options.newNodeId || newId();
  return {
    model: producePageModel(model, (draft) => {
      const found = findParentList(draft, options.nodeId);
      if (!found) return;
      if (!draft.imports.some((i) => i.name === options.name)) {
        draft.imports.push({
          name: options.name,
          // eslint-disable-next-line local/no-unvalidated-assertion
          path: chooseImportPath(draft, options.importPaths || {}) as string,
        });
      }
      found.list[found.index] = {
        id,
        kind: 'component',
        name: options.name,
        props: Object.fromEntries(options.props.map((p) => [p, { type: 'expr', value: p }])),
        children: null,
      };
    }),
    newNodeId: id,
  };
}

/** Replace one node in the tree with `next`, keeping callers responsible for id stability. */
export function replaceSubtree(
  model: PageModel,
  nodeId: string,
  next: Node
): ReplaceSubtreeResult {
  return {
    model: producePageModel(model, (draft) => {
      const found = findParentList(draft, nodeId);
      if (!found) return;
      found.list[found.index] = next;
    }),
  };
}

export function pasteSubtree(model: PageModel, options: PasteSubtreeOptions): PasteSubtreeResult {
  const insertables = options.insertables || [];
  const nodeId = options.node.id;
  return {
    model: producePageModel(model, (draft) => {
      for (const r of options.resolvedImports || []) {
        if (!draft.imports.some((i) => i.name === r.name)) {
          draft.imports.push({
            name: r.name,
            // eslint-disable-next-line local/no-unvalidated-assertion
            path: chooseImportPath(draft, r.paths) as string,
          });
        }
      }
      for (const imp of options.carriedImports || []) {
        if (!draft.imports.some((i) => i.name === imp.name)) draft.imports.push(imp);
      }
      if (options.statements?.length) {
        draft.extraFrontmatter = withStatements(draft.extraFrontmatter, options.statements);
      }
      const selId = options.selectedId;
      const pasted = options.node;
      if (selId) {
        const sel = findNodeById(draft.nodes, selId);
        if (sel && isParent(sel) && pasteLandsInside(sel, pasted, insertables)) {
          if (!Array.isArray(sel.children)) sel.children = [];
          sel.children.push(pasted);
          return;
        }
      }
      // Beside the selection — out past any ancestor that can't hold what the
      // paste renders (wrappers included).
      const slot = siblingSlotAfter(draft, selId, (p) => acceptsPastedNode(p, pasted, insertables));
      insertIntoModel(draft, pasted, slot);
    }),
    nodeId,
  };
}

export function stripBindingsAt(
  model: PageModel,
  nodeId: string,
  lostVars: string[]
): StripBindingsAtResult {
  let removed = 0;
  const next = producePageModel(model, (draft) => {
    const landed = findNodeById(draft.nodes, nodeId);
    if (!landed) return;
    removed = stripLostBindings(landed, lostVars);
  });
  if (!removed) return { model: next, removed: 0 };
  return {
    model: next,
    removed,
    toast: {
      msg: `Removed ${removed} binding${removed === 1 ? '' : 's'} that referenced ${lostVars.join(', ')}.`,
      kind: 'info',
    },
  };
}

export function addClassToNodes(
  model: PageModel,
  nodeIds: readonly string[],
  className: string,
): { model: PageModel; skipped: number } {
  const clean = String(className || '').trim();
  if (!clean) return { model, skipped: 0 };
  let skipped = 0;
  const seen = new Set<string>();
  const edits: { nodeId: string; key: string; value: PropValue }[] = [];
  for (const nodeId of nodeIds) {
    if (!nodeId || seen.has(nodeId)) continue;
    seen.add(nodeId);
    const node = findNodeById(model.nodes, nodeId);
    if (!node) continue;
    const props = propsOf(node);
    if (hasClass(props, clean)) continue;
    const edit = withClass(props, clean);
    if (!edit || !hasProps(node)) {
      skipped += 1;
      continue;
    }
    edits.push({ nodeId, key: edit.key, value: edit.value });
  }
  if (edits.length === 0) return { model, skipped };
  const next = producePageModel(model, (draft) => {
    for (const edit of edits) {
      const node = findNodeById(draft.nodes, edit.nodeId);
      if (!node || !hasProps(node)) continue;
      if (!node.props) node.props = {};
      node.props[edit.key] = edit.value;
    }
  });
  return { model: next, skipped };
}

export function addOwnClasses(
  model: PageModel,
  edits: readonly { nodeId: string; className: string }[],
): { model: PageModel; skipped: number } {
  let skipped = 0;
  const seen = new Set<string>();
  const applied: { nodeId: string; key: string; value: PropValue }[] = [];
  for (const edit of edits) {
    const clean = String(edit.className || '').trim();
    if (!edit.nodeId || !clean || seen.has(edit.nodeId)) continue;
    seen.add(edit.nodeId);
    const node = findNodeById(model.nodes, edit.nodeId);
    if (!node) continue;
    const props = propsOf(node);
    if (hasClass(props, clean)) continue;
    const next = withClass(props, clean);
    if (!next || !hasProps(node)) {
      skipped += 1;
      continue;
    }
    applied.push({ nodeId: edit.nodeId, key: next.key, value: next.value });
  }
  if (applied.length === 0) return { model, skipped };
  const next = producePageModel(model, (draft) => {
    for (const edit of applied) {
      const node = findNodeById(draft.nodes, edit.nodeId);
      if (!node || !hasProps(node)) continue;
      if (!node.props) node.props = {};
      node.props[edit.key] = edit.value;
    }
  });
  return { model: next, skipped };
}

export function addClass(model: PageModel, nodeId: string, className: string): AddClassResult {
  const clean = String(className || '').trim();
  if (!nodeId || !clean) return { model };
  const node = findNodeById(model.nodes, nodeId);
  if (!node) return { model };
  if (hasClass(propsOf(node), clean)) return { model };
  const edit = withClass(propsOf(node), clean);
  if (!edit) {
    return {
      model,
      toast: {
        msg: `Add ${clean} to this element yourself — its class comes from code AtomCrafter can't edit safely.`,
        kind: 'info',
      },
    };
  }
  return {
    model: producePageModel(model, (draft) => {
      const n = findNodeById(draft.nodes, nodeId);
      if (!n || !hasProps(n)) return;
      if (!n.props) n.props = {};
      n.props[edit.key] = edit.value;
    }),
  };
}

export function setSrcAssetProp(
  model: PageModel,
  options: SetSrcAssetPropOptions
): SetSrcAssetPropResult {
  return {
    model: producePageModel(model, (draft) => {
      const node = findNodeById(draft.nodes, options.nodeId);
      if (!node || !hasProps(node)) return;
      const spec = chooseImportPath(draft, options.paths);
      if (!spec) return;
      let local = (draft.imports || []).find((i) => !i.named && i.path === spec)?.name;
      if (!local) {
        const base = options.withoutRoot.split('/').pop()!.replace(/\.[^.]+$/, '');
        let candidate = base.replace(/[^A-Za-z0-9_$]/g, '_').replace(/^(\d)/, '_$1') || 'asset';
        const taken = new Set((draft.imports || []).map((i) => i.name));
        let n = 2;
        while (taken.has(candidate)) candidate = `${base}${n++}`;
        local = candidate;
        draft.imports.push({ name: local, path: spec });
      }
      if (!node.props) node.props = {};
      node.props[options.propName] = {
        type: 'expr',
        value: node.kind === 'element' ? `${local}.src` : local,
      };
      pruneImports(draft);
    }),
  };
}

export function removeDeadQueries(model: PageModel): RemoveDeadQueriesResult {
  const fm = model.extraFrontmatter || '';
  if (!fm.includes(QUERY_MARK)) return { model };
  const markup = JSON.stringify(model.nodes || []);
  const dead = markedQueries(fm).filter((q: { name: string; start: number; end: number }) => {
    const word = new RegExp(`\\b${q.name}\\b`);
    const elsewhere = fm.slice(0, q.start) + fm.slice(q.end);
    return !word.test(elsewhere) && !word.test(markup);
  });
  if (!dead.length) return { model };
  return {
    model: producePageModel(model, (draft) => {
      let next = draft.extraFrontmatter || '';
      for (const q of dead) next = removeMarkedQuery(next, q.name);
      draft.extraFrontmatter = next;
      if (!/\bgetCollection\b/.test(next) && !/\bgetCollection\b/.test(JSON.stringify(draft.nodes || []))) {
        draft.imports = draft.imports.filter(
          (i) => !(i.name === 'getCollection' && i.path === 'astro:content')
        );
      }
    }),
  };
}

export function ensureCollectionQuery(
  model: PageModel,
  collection: string
): EnsureCollectionQueryResult {
  const fm = model.extraFrontmatter || '';
  const existing = queriesInScope(fm).get(collection);
  if (existing) return { model, name: existing };
  const name = autoQueryName(collection, namesInScope(fm, model.imports));
  return {
    model: producePageModel(model, (draft) => {
      if (!draft.imports.some((i) => i.name === 'getCollection' && i.path === 'astro:content')) {
        draft.imports.push({
          name: 'getCollection',
          imported: 'getCollection',
          path: 'astro:content',
          quote: "'",
          named: true,
        });
      }
      const cur = draft.extraFrontmatter || '';
      const gap = cur && !cur.endsWith('\n') ? '\n' : '';
      draft.extraFrontmatter = `${cur}${gap}const ${name} = await getCollection('${collection}'); // ${QUERY_MARK}`;
    }),
    name,
  };
}
