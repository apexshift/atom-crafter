// consumer: structure-edit page use-cases — insert, copy, paste, change tag/kind,
// change layout, add class, set asset props (#703). All mutations go through
// injected `applyMutation`; tests inject a fake and must not import the compositor.

import {
  insertComponent as insertComponentModel,
  pasteSubtree,
  addClass,
  addClassToNodes as addClassToNodesModel,
  setNodesHidden as setNodesHiddenModel,
  setSrcAssetProp,
  setProp as setPropModel,
  changeNodeKind as changeNodeKindModel,
  changeLayout as changeLayoutModel,
  stripBindingsAt,
  cloneWithNewIds,
  duplicateNode as duplicateNodeModel,
  type Node,
  type PageModel,
  type Toast,
  type AddClassResult,
  type ImportPaths,
  type MoveTarget,
  type LayoutChoice,
} from '../../../../engine/page/pageModel.ts';
import { describeNode, loopVarsAt } from '../../../../engine/page/pageModelQueries.ts';
import { namesUsedIn, neededFrontmatter } from '../../../../engine/page/frontmatterMove.ts';
import { ASTRO_ASSETS } from '../../../../engine/asset/astroAssets.ts';
import { isParent, nameOf } from '../../../../engine/page/node';
import { acceptsClassIn, classesIn, elementClassRenames, type ElementClassRenames, type ElementSheetCommit } from '../../../../engine/page/elementClasses.ts';
import { ELEMENT_SHEET } from '../../../../shared/elementClass.ts';
import { afterClassRuleDrop, type DropClassRules } from './elementClassSheets.ts';
import type { UndoExtender } from '../../../../engine/page/history.ts';

// ----------------------------------------------------------------
// Shared types (mirror unlinkComponent.ts pattern)
// ----------------------------------------------------------------

import type { ApplyMutation } from '../usePageModel.ts';

export type ResolveImportPath = (targetPath: string) => Promise<ImportPaths>;

export type CopyClassSheets = (renames: ElementClassRenames) => Promise<UndoExtender | undefined>;
export type ImportElementSheet = (model: PageModel) => PageModel;

export type NodeClipboard = {
  node: Node;
  vars: string[];
  frontmatter?: string;
  imports?: PageModel['imports'];
  pagePath?: string | null;
};

// ----------------------------------------------------------------
// addClassToNode
// ----------------------------------------------------------------

export type AddClassDeps = {
  applyMutation: ApplyMutation;
};

export function addClassToNode(
  deps: AddClassDeps,
  ctx: { nodeId: string; className: string },
): void {
  const clean = String(ctx.className || '').trim();
  if (!ctx.nodeId || !clean) return;
  deps.applyMutation((model) => addClass(model, ctx.nodeId, clean), {
    label: `Add class ${clean}`,
    immediate: true,
  });
}

export type CommitElementSheetDeps = AddClassDeps & {
  importElementSheet: ImportElementSheet;
};

export function commitElementSheet(
  deps: CommitElementSheetDeps,
  { adds, extendUndo }: ElementSheetCommit,
): void {
  deps.applyMutation((model) => {
    let classed: AddClassResult = { model };
    for (const add of adds) {
      const next = addClass(classed.model, add.nodeId, add.className);
      classed = next.toast ? next : { ...classed, model: next.model };
    }
    return { ...classed, model: deps.importElementSheet(classed.model) };
  }, {
    label: adds.length === 0 ? `Edit styles (${ELEMENT_SHEET})` : adds.length === 1 ? `Add class ${adds[0]?.className}` : `Add ${adds.length} element classes`,
    immediate: true,
    extendUndo,
  });
}

export function setNodesHidden(
  deps: AddClassDeps,
  ctx: { nodeIds: readonly string[]; hidden: boolean },
): void {
  if (ctx.nodeIds.length === 0) return;
  deps.applyMutation((model) => setNodesHiddenModel(model, ctx.nodeIds, ctx.hidden), {
    label: ctx.hidden ? 'Hide' : 'Show',
    immediate: true,
  });
}

export function addClassToNodes(
  deps: AddClassDeps,
  ctx: { nodeIds: readonly string[]; className: string },
): void {
  const clean = String(ctx.className || '').trim();
  if (!clean || ctx.nodeIds.length === 0) return;
  deps.applyMutation((model) => {
    const result = addClassToNodesModel(model, ctx.nodeIds, clean);
    if (!result.skipped) return { model: result.model };
    const count = result.skipped;
    return {
      model: result.model,
      toast: {
        msg: `Add ${clean} yourself on ${count} element${count === 1 ? '' : 's'} — their class comes from code AtomCrafter can't edit safely.`,
        kind: 'info',
      },
    };
  }, {
    label: `Add class ${clean}`,
    immediate: true,
  });
}

// ----------------------------------------------------------------
// setAssetProp
// ----------------------------------------------------------------

export type SetAssetPropRepo = {
  importPathFor: (payload: {
    pagePath: string;
    targetPath: string;
    projectPath?: string;
  }) => Promise<
    | { ok: true; value: { relative: string; srcRelative?: string | null } }
    | { ok: false; error?: { message: string } }
  >;
};

export type SetAssetPropDeps = {
  applyMutation: ApplyMutation;
  pageRepo: SetAssetPropRepo;
};

export type SetAssetPropContext = {
  nodeId: string;
  propName: string;
  picked: unknown;
  pagePath: string;
  projectPath: string | null | undefined;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

export async function setAssetProp(
  deps: SetAssetPropDeps,
  ctx: SetAssetPropContext,
): Promise<void> {
  if (!isRecord(ctx.picked) || typeof ctx.picked.rel !== 'string') return;
  const withoutRoot = ctx.picked.rel.split('/').slice(1).join('/');
  if (ctx.picked.root !== 'src') {
    deps.applyMutation(
      (model) => setPropModel(model, ctx.nodeId, ctx.propName, {
        type: 'string',
        value: '/' + withoutRoot,
      }),
      { label: `Set ${ctx.propName}`, immediate: true },
    );
    return;
  }
  const abs =
    typeof ctx.picked.abs === 'string'
      ? ctx.picked.abs
      : `${ctx.projectPath || ''}/${ctx.picked.rel}`;
  const ipr = await deps.pageRepo.importPathFor({
    pagePath: ctx.pagePath,
    targetPath: abs,
    projectPath: ctx.projectPath ?? undefined,
  });
  if (!ipr.ok) return;
  const paths: ImportPaths = {
    relative: ipr.value.relative,
    ...(ipr.value.srcRelative != null ? { srcRelative: ipr.value.srcRelative } : {}),
  };
  deps.applyMutation(
    (model) => setSrcAssetProp(model, { nodeId: ctx.nodeId, propName: ctx.propName, paths, withoutRoot }),
    { label: `Set ${ctx.propName}`, immediate: true },
  );
}

// ----------------------------------------------------------------
// insertComponent
// ----------------------------------------------------------------

export type InsertableInfo = {
  name: string;
  path?: string;
  slots?: string[];
  slotText?: boolean;
  acceptsClass?: boolean;
};

export type InsertComponentDeps = {
  applyMutation: ApplyMutation;
  resolveImportPath: ResolveImportPath;
  setSelectedId: (id: string) => void;
};

export type InsertComponentContext = {
  insertable: InsertableInfo;
  target: MoveTarget;
};

export async function insertComponent(
  deps: InsertComponentDeps,
  ctx: InsertComponentContext,
): Promise<void> {
  const { insertable, target } = ctx;
  if (!insertable.path) return;
  const paths = await deps.resolveImportPath(insertable.path);
  let nodeId: string | null = null;
  deps.applyMutation(
    (model) => {
      const result = insertComponentModel(model, {
        name: insertable.name,
        target,
        importPaths: paths,
        slots: insertable.slots,
        slotText: !!insertable.slotText,
        acceptsClass: !!insertable.acceptsClass,
      });
      nodeId = result.nodeId;
      return result;
    },
    { label: `Insert ${insertable.name}`, immediate: true },
  );
  if (nodeId) deps.setSelectedId(nodeId);
}

// ----------------------------------------------------------------
// copyNode
// ----------------------------------------------------------------

export type CopyNodeDeps = {
  setClipboard: (clip: NodeClipboard) => void;
  showToast: (msg: string, kind: Toast['kind']) => void;
};

export type CopyNodeContext = {
  model: PageModel;
  nodeId: string;
  pagePath: string | null;
};

function findNodeById(nodes: Node[] | null | undefined, id: string): Node | null {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    if (isParent(node) && Array.isArray(node.children)) {
      const found = findNodeById(node.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function copyNode(deps: CopyNodeDeps, ctx: CopyNodeContext): void {
  const node = findNodeById(ctx.model.nodes, ctx.nodeId);
  if (!node) return;
  deps.setClipboard({
    node: structuredClone(node),
    vars: loopVarsAt(ctx.model.nodes, ctx.nodeId),
    frontmatter: ctx.model.extraFrontmatter || '',
    imports: (ctx.model.imports || []).map((i) => ({ name: i.name, path: i.path })),
    pagePath: ctx.pagePath,
  });
  deps.showToast(`Copied ${nameOf(node) || 'text'}`, 'success');
}

// ----------------------------------------------------------------
// pasteNode
// ----------------------------------------------------------------

export type PasteNodeRepo = {
  rebaseImport: (payload: {
    fromPagePath: string;
    toPagePath: string;
    spec: string;
  }) => Promise<{ ok: true; value: { path: string } } | { ok: false; error?: unknown }>;
};

export type PasteNodeDeps = {
  applyMutation: ApplyMutation;
  pageRepo: PasteNodeRepo;
  resolveImportPath: ResolveImportPath;
  showToast: (msg: string, kind: Toast['kind']) => void;
  setSelectedId: (id: string) => void;
  copyClassSheets: CopyClassSheets;
  importElementSheet: ImportElementSheet;
};

export type PasteNodeContext = {
  clipboard: NodeClipboard;
  model: PageModel;
  selectedId: string | null;
  currentPagePath: string | null;
  insertables: ReadonlyArray<InsertableInfo>;
};

export async function pasteNode(
  deps: PasteNodeDeps,
  ctx: PasteNodeContext,
): Promise<void> {
  const { clipboard: clip, model, selectedId, currentPagePath, insertables } = ctx;
  const names = namesUsedIn([clip.node]);
  const knows = (nm: string) =>
    model.imports.some((i) => i.name === nm) ||
    new RegExp(`\\b${nm.replace(/\$/g, '\\$')}\\b`).test(model.extraFrontmatter || '');
  const missing = [...names].filter((nm) => !knows(nm));
  const resolved: { name: string; paths: ImportPaths }[] = [];
  const byScan = new Set<string>();
  for (const nm of missing) {
    const target = insertables.find((c) => c.name === nm);
    if (target?.path) {
      byScan.add(nm);
      resolved.push({ name: nm, paths: await deps.resolveImportPath(target.path) });
    }
  }
  const carried = neededFrontmatter({
    names: missing.filter((nm) => !byScan.has(nm)),
    frontmatter: clip.frontmatter || '',
    imports: clip.imports || [],
    has: knows,
  });
  const carriedImports: PageModel['imports'] = [];
  for (const imp of carried.imports) {
    let nextPath = imp.path;
    if (imp.path && clip.pagePath && imp.path.startsWith('.')) {
      if (currentPagePath) {
        const rb = await deps.pageRepo.rebaseImport({
          fromPagePath: clip.pagePath,
          toPagePath: currentPagePath,
          spec: imp.path,
        });
        if (rb.ok) nextPath = rb.value.path;
      }
    }
    carriedImports.push({ name: imp.name, path: nextPath || imp.path || '' });
  }
  const taken = classesIn(model.nodes);
  const renames = elementClassRenames([clip.node], taken);
  const clone = cloneWithNewIds(clip.node, { renames, taken, acceptsClass: acceptsClassIn(insertables) });
  const extendUndo = renames.size ? await deps.copyClassSheets(renames) : undefined;
  // One mutation, so the paste and the bindings it lost undo as one step (#759).
  deps.applyMutation(
    (m) => {
      const pasted = pasteSubtree(extendUndo ? deps.importElementSheet(m) : m, {
        node: clone,
        selectedId,
        resolvedImports: resolved,
        carriedImports,
        statements: carried.statements,
        insertables: [...insertables],
      }).model;
      const inScope = loopVarsAt(pasted.nodes, clone.id);
      const lost = (clip.vars || []).filter((v: string) => !inScope.includes(v));
      return stripBindingsAt(pasted, clone.id, lost);
    },
    { label: `Paste ${nameOf(clip.node) || 'text'}`, immediate: true, extendUndo },
  );
  deps.setSelectedId(clone.id);
  const brought = [
    ...carriedImports.map((i) => i.name),
    ...carried.statements.map((s) => s.name),
  ];
  if (brought.length) {
    deps.showToast(
      `Brought ${brought.map((n) => `\`${n}\``).join(', ')} across from the page it was copied from.`,
      'info',
    );
  }
}

export type DuplicateNodeDeps = {
  applyMutation: ApplyMutation;
  copyClassSheets: CopyClassSheets;
  importElementSheet: ImportElementSheet;
};

export async function duplicateNode(
  deps: DuplicateNodeDeps,
  ctx: { model: PageModel; nodeId: string; insertables: ReadonlyArray<InsertableInfo> },
): Promise<void> {
  const src = findNodeById(ctx.model.nodes, ctx.nodeId);
  if (!src) return;
  const renames = elementClassRenames([src], classesIn(ctx.model.nodes));
  const refused = duplicateNodeModel(ctx.model, ctx.nodeId).toast?.kind === 'error';
  const extendUndo = renames.size && !refused ? await deps.copyClassSheets(renames) : undefined;
  deps.applyMutation(
    (m) => {
      const result = duplicateNodeModel(m, ctx.nodeId, renames, acceptsClassIn(ctx.insertables));
      return { model: extendUndo ? deps.importElementSheet(result.model) : result.model, suggestedNextId: result.newNodeId, ...(result.toast ? { toast: result.toast } : {}) };
    },
    { label: `Duplicate ${describeNode(ctx.model, ctx.nodeId)}`, immediate: true, extendUndo },
  );
}

// ----------------------------------------------------------------
// changeNodeKind
// ----------------------------------------------------------------

export type ChangeNodeKindDeps = {
  applyMutation: ApplyMutation;
  resolveImportPath: ResolveImportPath;
  dropClassRules?: DropClassRules;
};

export type ChangeNodeKindContext = {
  nodeId: string;
  newTag: string;
  model: PageModel;
  insertables: ReadonlyArray<InsertableInfo>;
};

export async function changeNodeKind(
  deps: ChangeNodeKindDeps,
  ctx: ChangeNodeKindContext,
): Promise<boolean> {
  const { nodeId, newTag, model, insertables } = ctx;
  const name = String(newTag || '').trim();
  if (!/^[A-Z][\w$]*$/.test(name)) return false;
  const already = (model.imports || []).some((i) => i.name === name);
  const comp = insertables.find((c) => c.name === name);
  const asset = ASTRO_ASSETS.some((a) => a.name === name);
  if (!already && !comp && !asset) return false;
  let importPath: string | undefined;
  if (comp && !already && comp.path) {
    const paths = await deps.resolveImportPath(comp.path);
    // Mirror the chooseImportPath logic: prefer srcRelative alias if model uses one
    if (paths.srcRelative) {
      for (const imp of model.imports) {
        if (imp.path.startsWith('.')) continue;
        for (const marker of ['/components/', '/layouts/']) {
          const idx = imp.path.indexOf(marker);
          if (idx > 0) {
            importPath = imp.path.slice(0, idx + 1) + paths.srcRelative;
            break;
          }
        }
        if (importPath) break;
      }
    }
    importPath = importPath ?? paths.relative ?? '';
  }
  const change = (m: PageModel) => changeNodeKindModel(m, nodeId, name, [...insertables], importPath ? { importPath } : undefined);
  await new Promise<void>((applied) => {
    afterClassRuleDrop(deps.dropClassRules, model, (m) => change(m).model, (extendUndo) => {
      deps.applyMutation(change, { label: `Change ${describeNode(model, nodeId)} to ${name}`, immediate: true, extendUndo });
      applied();
    });
  });
  return true;
}

// ----------------------------------------------------------------
// changeLayout
// ----------------------------------------------------------------

export type LayoutInfo = { name: string; path: string };

export type ChangeLayoutDeps = {
  applyMutation: ApplyMutation;
  resolveImportPath: ResolveImportPath;
  setSelectedId?: (updater: (id: string | null) => string | null) => void;
};

export type ChangeLayoutContext = {
  layoutName: string;
  model: PageModel;
  format: string | null | undefined;
  layouts: ReadonlyArray<LayoutInfo>;
};

export async function changeLayout(
  deps: ChangeLayoutDeps,
  ctx: ChangeLayoutContext,
): Promise<void> {
  const { layoutName, model, format, layouts } = ctx;
  const isMd = format === 'md' || format === 'mdx';

  if (isMd) {
    const layout = layoutName ? layouts.find((l) => l.name === layoutName) : null;
    if (layoutName && !layout) return;
    let rel: string | null = null;
    if (layout) {
      const paths = await deps.resolveImportPath(layout.path);
      rel = paths.relative ?? null;
    }
    const choice: LayoutChoice = layout && rel
      ? { name: layout.name, importPath: rel, relativePath: rel }
      : null;
    deps.applyMutation((m) => changeLayoutModel(m, choice), {
      label: choice ? `Change layout ${choice.name}` : 'Remove layout',
      immediate: true,
    });
    return;
  }

  if (!layoutName) {
    deps.applyMutation((m) => changeLayoutModel(m, null), { label: 'Remove layout', immediate: true });
    deps.setSelectedId?.((id) => (id === 'layout' ? null : id));
    return;
  }

  const layout = layouts.find((l) => l.name === layoutName);
  if (!layout) return;
  const paths = await deps.resolveImportPath(layout.path);
  // Mirror chooseImportPath: prefer srcRelative alias if model uses one
  let chosenPath: string | undefined;
  if (paths.srcRelative) {
    for (const imp of model.imports) {
      if (imp.path.startsWith('.')) continue;
      for (const marker of ['/components/', '/layouts/']) {
        const idx = imp.path.indexOf(marker);
        if (idx > 0) {
          chosenPath = imp.path.slice(0, idx + 1) + paths.srcRelative;
          break;
        }
      }
      if (chosenPath) break;
    }
  }
  const importPath = chosenPath ?? paths.relative ?? '';
  const choice: LayoutChoice = { name: layout.name, importPath };
  deps.applyMutation((m) => changeLayoutModel(m, choice), {
    label: `Change layout ${layout.name}`,
    immediate: true,
  });
}
