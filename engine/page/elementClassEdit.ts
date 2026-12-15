import { namesIn, withClass } from '../class/classAttr.ts';
import { removeClassRules } from '../css/removeClassRules.ts';
import { isElementStylesheetPath } from '../../shared/cascadeLayers.ts';
import { isElementClass, mintElementClass } from '../../shared/elementClass.ts';
import type { PageModel } from '../../shared/domain/pageModel.ts';
import type { PropValue } from '../../shared/domain/pageNode.ts';
import { classesIn } from './elementClasses.ts';
import type { Insertable } from './insertable.ts';
import { childrenOf, hasProps, nameOf, propsOf, type Node } from './node.ts';
import {
  changeElementTag,
  changeNodeKind,
  insertAstroAsset,
  insertComponent,
  insertNode,
  type ImportPaths,
  type MoveTarget,
} from './pageModel.ts';
import { findNodeById } from './pageModelQueries.ts';
import { producePageModel } from './pageModelProduce.ts';
export { componentAcceptsClass } from '../astro/acceptsClass.ts';

declare function structuredClone<T>(value: T): T;

const NO_BOX = new Set([
  'head',
  'title',
  'meta',
  'link',
  'base',
  'script',
  'style',
  'template',
  'slot',
  'br',
  'wbr',
]);

const CLASS_KEYS = ['class', 'class:list'] as const;

const REFUSED_NOTICE =
  "This component doesn't accept a class, so the element class and its rules were removed.";

export type Stylesheet = { readonly path: string; readonly css: string };

export type ElementClassEdit =
  | { type: 'insert-node'; node: Node; target: MoveTarget; acceptsClass?: boolean }
  | {
      type: 'insert-component';
      name: string;
      target: MoveTarget;
      importPaths: ImportPaths;
      slots?: string[];
      slotText?: boolean;
      acceptsClass: boolean;
      nodeId?: string;
    }
  | { type: 'insert-asset'; name: string; target: MoveTarget; nodeId?: string }
  | { type: 'change-tag'; nodeId: string; tag: string }
  | {
      type: 'change-kind';
      nodeId: string;
      name: string;
      insertables: Insertable[];
      importPath?: string;
      acceptsClass: boolean;
    };

export type ElementClassMutation = {
  model: PageModel;
  stylesheets: readonly Stylesheet[];
  notice: string | null;
  nodeId: string | null;
};

type EditInput = {
  model: PageModel;
  stylesheets: readonly Stylesheet[];
  edit: ElementClassEdit;
  taken?: ReadonlySet<string>;
  random?: () => number;
};

export function applyElementClassEdit(input: EditInput): ElementClassMutation {
  switch (input.edit.type) {
    case 'insert-node':
      return applyInsertNode(input, input.edit);
    case 'insert-component':
      return applyInsertComponent(input, input.edit);
    case 'insert-asset':
      return applyInsertAsset(input, input.edit);
    case 'change-tag':
      return applyChangeTag(input, input.edit);
    case 'change-kind':
      return applyChangeKind(input, input.edit);
    default: {
      const unexpected: never = input.edit;
      return unexpected;
    }
  }
}

function applyInsertNode(
  input: EditInput,
  edit: Extract<ElementClassEdit, { type: 'insert-node' }>,
): ElementClassMutation {
  const clone = structuredClone(edit.node);
  stamp(clone, edit.acceptsClass === true, takenNames(input.model, input.taken, clone), randomOf(input));
  const inserted = insertNode(input.model, clone, edit.target);
  return done(inserted.model, input.stylesheets, null, inserted.nodeId);
}

function applyInsertComponent(
  input: EditInput,
  edit: Extract<ElementClassEdit, { type: 'insert-component' }>,
): ElementClassMutation {
  const inserted = insertComponent(input.model, {
    name: edit.name,
    target: edit.target,
    importPaths: edit.importPaths,
    ...(edit.slots !== undefined ? { slots: edit.slots } : {}),
    ...(edit.slotText !== undefined ? { slotText: edit.slotText } : {}),
    ...(edit.nodeId !== undefined ? { nodeId: edit.nodeId } : {}),
  });
  const model = stampAt(inserted.model, inserted.nodeId, edit.acceptsClass, input);
  return done(model, input.stylesheets, null, inserted.nodeId);
}

function applyInsertAsset(
  input: EditInput,
  edit: Extract<ElementClassEdit, { type: 'insert-asset' }>,
): ElementClassMutation {
  const inserted = insertAstroAsset(input.model, {
    name: edit.name,
    target: edit.target,
    ...(edit.nodeId !== undefined ? { nodeId: edit.nodeId } : {}),
  });
  const model = stampAt(inserted.model, inserted.nodeId, true, input);
  return done(model, input.stylesheets, null, inserted.nodeId);
}

function applyChangeTag(
  input: EditInput,
  edit: Extract<ElementClassEdit, { type: 'change-tag' }>,
): ElementClassMutation {
  const changed = changeElementTag(input.model, edit.nodeId, edit.tag);
  return done(changed.model, input.stylesheets, null, edit.nodeId);
}

function applyChangeKind(
  input: EditInput,
  edit: Extract<ElementClassEdit, { type: 'change-kind' }>,
): ElementClassMutation {
  const before = findNodeById(input.model.nodes, edit.nodeId);
  const changed = changeNodeKind(
    input.model,
    edit.nodeId,
    edit.name,
    edit.insertables,
    edit.importPath ? { importPath: edit.importPath } : undefined,
  );
  const after = findNodeById(changed.model.nodes, edit.nodeId);
  const converted = !!after && after.kind === 'component' && after.name === edit.name && nameOf(before) !== edit.name;
  if (edit.acceptsClass || !converted) return done(changed.model, input.stylesheets, null, edit.nodeId);
  return stripRefused(changed.model, edit.nodeId, input.stylesheets);
}

function stampAt(model: PageModel, nodeId: string, acceptsClass: boolean, input: EditInput): PageModel {
  if (!acceptsClass) return model;
  const taken = takenNames(model, input.taken, null);
  const random = randomOf(input);
  return producePageModel(model, (draft) => {
    const node = findNodeById(draft.nodes, nodeId);
    if (node) stamp(node, true, taken, random);
  });
}

function stamp(node: Node, acceptsClass: boolean, taken: Set<string>, random: () => number): void {
  if (wantsBox(node, acceptsClass) && !carriesElementClass(node)) {
    const name = mintElementClass(taken, random);
    taken.add(name);
    writeClass(node, name);
  }
  const kids = childrenOf(node);
  if (!kids) return;
  for (const kid of kids) stamp(kid, acceptsClass, taken, random);
}

function wantsBox(node: Node, acceptsClass: boolean): boolean {
  if (node.kind === 'element') return !NO_BOX.has(node.name.toLowerCase());
  if (node.kind === 'component') return acceptsClass;
  return false;
}

function carriesElementClass(node: Node): boolean {
  const props = propsOf(node);
  if (!props) return false;
  for (const key of CLASS_KEYS) {
    if (namesIn(props[key]).some((name) => isElementClass(name))) return true;
  }
  return false;
}

function writeClass(node: Node, name: string): void {
  if (!hasProps(node)) return;
  const edit = withClass(propsOf(node), name);
  if (!edit) return;
  if (!node.props) node.props = {};
  node.props[edit.key] = edit.value;
}

function takenNames(model: PageModel, taken: ReadonlySet<string> | undefined, subtree: Node | null): Set<string> {
  const names = new Set<string>(taken);
  for (const name of classesIn(model.nodes)) names.add(name);
  if (subtree) collectNames(subtree, names);
  return names;
}

function collectNames(node: Node, names: Set<string>): void {
  const props = propsOf(node);
  if (props) {
    for (const key of CLASS_KEYS) {
      for (const name of namesIn(props[key])) names.add(name);
    }
  }
  const kids = childrenOf(node);
  if (!kids) return;
  for (const kid of kids) collectNames(kid, names);
}

function stripRefused(
  model: PageModel,
  nodeId: string,
  stylesheets: readonly Stylesheet[],
): ElementClassMutation {
  const removed: string[] = [];
  const next = producePageModel(model, (draft) => {
    const node = findNodeById(draft.nodes, nodeId);
    if (!node || !hasProps(node) || !node.props) return;
    for (const key of CLASS_KEYS) {
      const prop = node.props[key];
      if (!prop) continue;
      const stripped = stripClassValue(prop);
      removed.push(...stripped.removed);
      if (stripped.removed.length === 0) continue;
      if (stripped.next) node.props[key] = stripped.next;
      else delete node.props[key];
    }
  });
  if (removed.length === 0) return done(next, stylesheets, null, nodeId);
  const still = classesIn(next.nodes);
  const gone = new Set(removed.filter((name) => !still.has(name)));
  return done(next, dropRules(stylesheets, gone), REFUSED_NOTICE, nodeId);
}

function stripClassValue(prop: PropValue): { next: PropValue | null; removed: string[] } {
  if (prop.type === 'string') return stripWords(prop.value);
  if (prop.type === 'expr') return stripExpression(prop.value);
  return { next: prop, removed: [] };
}

function stripWords(value: string): { next: PropValue | null; removed: string[] } {
  const removed: string[] = [];
  const kept: string[] = [];
  for (const word of value.split(/\s+/)) {
    if (!word) continue;
    if (isElementClass(word)) removed.push(word);
    else kept.push(word);
  }
  if (removed.length === 0) return { next: { type: 'string', value }, removed };
  if (kept.length === 0) return { next: null, removed };
  return { next: { type: 'string', value: kept.join(' ') }, removed };
}

function stripExpression(value: string): { next: PropValue | null; removed: string[] } {
  const removed: string[] = [];
  const replaced = value.replace(/"([^"\\]*)"|'([^'\\]*)'|`([^`\\]*)`/g, (full, dq?: string, sq?: string, tq?: string) => {
    const inner = dq ?? sq ?? tq ?? '';
    const quote = full.charAt(0);
    const words = inner.split(/\s+/).filter(Boolean);
    const kept = words.filter((word) => {
      if (!isElementClass(word)) return true;
      removed.push(word);
      return false;
    });
    if (kept.length === words.length) return full;
    if (quote === '`') return `\`${kept.join(' ')}\``;
    if (kept.length === 0) return '';
    return `${quote}${kept.join(' ')}${quote}`;
  });
  if (removed.length === 0) return { next: { type: 'expr', value }, removed };
  const cleaned = replaced.replace(/\[\s*,/g, '[').replace(/,\s*,/g, ',').replace(/,\s*]/g, ']');
  if (isBlankClassExpr(cleaned)) return { next: null, removed };
  return { next: { type: 'expr', value: cleaned }, removed };
}

function isBlankClassExpr(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === '' || trimmed === '[]' || trimmed === '""' || trimmed === "''" || trimmed === '``';
}

function dropRules(sheets: readonly Stylesheet[], names: ReadonlySet<string>): readonly Stylesheet[] {
  if (names.size === 0) return sheets;
  let changed = false;
  const next = sheets.map((sheet) => {
    if (!isElementStylesheetPath(sheet.path)) return sheet;
    const css = removeClassRules(sheet.css, names);
    if (css === sheet.css) return sheet;
    changed = true;
    return { path: sheet.path, css };
  });
  return changed ? next : sheets;
}

function done(
  model: PageModel,
  stylesheets: readonly Stylesheet[],
  notice: string | null,
  nodeId: string | null,
): ElementClassMutation {
  return { model, stylesheets, notice, nodeId };
}

function randomOf(input: EditInput): () => number {
  return input.random ?? Math.random;
}
