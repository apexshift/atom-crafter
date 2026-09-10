// Code dock binding: pane show/apply + Enter routing over the page model
// (spec #99 / tickets #100, #104). Pure — no React, no IPC. HTML serialize/parse
// is injected via TemplateCodec.

import {
  setFrontmatter,
  setNodeText,
  replaceSubtree,
  type Node,
  type PageModel,
} from './pageModel';

export type PaneId = 'frontmatter' | 'html' | 'css' | 'js';

export type PaneView =
  | { status: 'value'; value: string }
  | { status: 'empty'; reason: string };

export type DockSelection =
  | { type: 'none' }
  | { type: 'multi' }
  | { type: 'frontmatter' }
  | { type: 'node'; node: Node };

export type TemplateCodec = {
  serializeNodes: (nodes: Node[]) => string;
  parseTemplate: (source: string) => { nodes: Node[]; clean: boolean };
};

export type ApplyOk = { ok: true; model: PageModel };
export type ApplyRefused = { ok: false; reason: string };
export type ApplyResult = ApplyOk | ApplyRefused;

const SELECT_ELEMENT = 'Select an HTML element in the navigator.';

export const EMPTY = {
  htmlElement: SELECT_ELEMENT,
  htmlNoCodec: 'HTML source for this selection isn’t available yet.',
  openComponent: 'Component instances aren’t editable as HTML here — open the component file.',
  text: SELECT_ELEMENT,
  rawStyle: 'Select a <style> block in the navigator.',
  rawScript: 'Select a <script> block in the navigator.',
  rawOther: SELECT_ELEMENT,
  frontmatter: SELECT_ELEMENT,
  none: SELECT_ELEMENT,
  multi: 'Select a single HTML element in the navigator.',
  branch: SELECT_ELEMENT,
  map: SELECT_ELEMENT,
  chunkGroup: SELECT_ELEMENT,
  css: 'Select a <style> block in the navigator.',
  js: 'Select a <script> block in the navigator.',
} as const;

export function frontmatterSource(model: PageModel): string {
  return [
    ...model.imports.map((i) => `import ${i.name} from '${i.path}';`),
    ...(model.extraFrontmatter ? ['', model.extraFrontmatter] : []),
  ].join('\n');
}

function empty(reason: string): PaneView {
  return { status: 'empty', reason };
}

function value(v: string): PaneView {
  return { status: 'value', value: v };
}

function htmlView(selection: DockSelection, codec: TemplateCodec | null): PaneView {
  if (selection.type === 'none') return empty(EMPTY.none);
  if (selection.type === 'multi') return empty(EMPTY.multi);
  if (selection.type === 'frontmatter') return empty(EMPTY.frontmatter);
  const node = selection.node;
  switch (node.kind) {
    case 'element':
      if (!codec) return empty(EMPTY.htmlNoCodec);
      return value(codec.serializeNodes([node]));
    case 'component':
      return empty(EMPTY.openComponent);
    case 'text':
      return empty(EMPTY.text);
    case 'raw':
      if (node.name === 'style') return empty(EMPTY.rawStyle);
      if (node.name === 'script') return empty(EMPTY.rawScript);
      return empty(EMPTY.rawOther);
    case 'branch':
      return empty(EMPTY.branch);
    case 'map':
      return empty(EMPTY.map);
    case 'chunk-group':
      return empty(EMPTY.chunkGroup);
    default:
      return empty(EMPTY.htmlElement);
  }
}

function rawInnerView(selection: DockSelection, tag: 'style' | 'script', reason: string): PaneView {
  if (selection.type !== 'node') return empty(reason);
  const node = selection.node;
  if (node.kind === 'raw' && node.name === tag) return value(node.inner ?? '');
  return empty(reason);
}

/** What each dock pane should show for this model + selection. */
export function paneViews(
  model: PageModel,
  selection: DockSelection,
  codec: TemplateCodec | null = null
): Record<PaneId, PaneView> {
  return {
    frontmatter: value(frontmatterSource(model)),
    html: htmlView(selection, codec),
    css: rawInnerView(selection, 'style', EMPTY.css),
    js: rawInnerView(selection, 'script', EMPTY.js),
  };
}

/**
 * Enter / “Edit code” routing (#104): which dock pane to open or focus for
 * this selection. Empty-matrix selections return null (Enter no-op).
 */
export function routeSelectionToPane(selection: DockSelection): PaneId | null {
  if (selection.type === 'frontmatter') return 'frontmatter';
  if (selection.type !== 'node') return null;
  const node = selection.node;
  if (node.kind === 'element') return 'html';
  if (node.kind === 'raw' && node.name === 'style') return 'css';
  if (node.kind === 'raw' && node.name === 'script') return 'js';
  return null;
}

export const REFUSE = {
  htmlDirty: 'Markup the page model can’t represent.',
  htmlArity: 'HTML pane edits must be a single root element.',
  htmlEmpty: 'HTML pane edits can’t be empty.',
  missingTarget: 'Nothing to write for this selection.',
} as const;

/** Apply a pane edit. Returns the next model or a refused write. */
export function applyPane(
  model: PageModel,
  pane: PaneId,
  nextValue: string,
  selection: DockSelection,
  codec: TemplateCodec
): ApplyResult {
  if (pane === 'frontmatter') {
    return { ok: true, model: setFrontmatter(model, nextValue).model };
  }

  if (pane === 'css' || pane === 'js') {
    if (selection.type !== 'node') return { ok: false, reason: REFUSE.missingTarget };
    const node = selection.node;
    const want = pane === 'css' ? 'style' : 'script';
    if (node.kind !== 'raw' || node.name !== want) {
      return { ok: false, reason: REFUSE.missingTarget };
    }
    return { ok: true, model: setNodeText(model, node.id, nextValue).model };
  }

  // HTML
  if (selection.type !== 'node' || selection.node.kind !== 'element') {
    return { ok: false, reason: REFUSE.missingTarget };
  }
  const selectedId = selection.node.id;
  const parsed = codec.parseTemplate(nextValue);
  if (!parsed.clean) return { ok: false, reason: REFUSE.htmlDirty };
  if (parsed.nodes.length === 0) return { ok: false, reason: REFUSE.htmlEmpty };
  if (parsed.nodes.length !== 1) return { ok: false, reason: REFUSE.htmlArity };

  const root: Node = { ...parsed.nodes[0], id: selectedId };
  // Drop location/source crumbs so the serializer owns the next write.
  delete root.source;
  delete root.attrSource;
  delete root.start;
  delete root.end;

  return { ok: true, model: replaceSubtree(model, selectedId, root).model };
}
