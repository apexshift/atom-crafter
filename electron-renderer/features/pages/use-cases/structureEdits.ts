// consumer: structure-edit page use-cases — insert, copy, paste, change tag/kind,
// change layout, add class, set asset props (#703). All mutations go through
// injected `applyMutation`; tests inject a fake and must not import the compositor.

import {
  addClass,
  addClassToNodes as addClassToNodesModel,
  addOwnClasses as addOwnClassesModel,
  setNodesHidden as setNodesHiddenModel,
  setSrcAssetProp,
  setProp as setPropModel,
  changeLayout as changeLayoutModel,
  stripBindingsAt,
  duplicateNode as duplicateNodeModel,
  type Node,
  type PageModel,
  type Toast,
  type ImportPaths,
  type MoveTarget,
  type LayoutChoice,
} from '../../../../engine/page/pageModel.ts';
import { applyElementClassEdit } from '../../../../engine/page/elementClassEdit.ts';
import { describeNode, loopVarsAt } from '../../../../engine/page/pageModelQueries.ts';
import { namesUsedIn, neededFrontmatter } from '../../../../engine/page/frontmatterMove.ts';
import { ASTRO_ASSETS } from '../../../../engine/asset/astroAssets.ts';
import { isParent, nameOf } from '../../../../engine/page/node';
import type { UndoExtender } from '../../../../engine/page/history.ts';
import type { SheetText } from './elementClassSheets.ts';
import { planCopiedClasses, type ElementClassSheetDeps } from './planCopiedClasses.ts';

// ----------------------------------------------------------------
// Shared types (mirror unlinkComponent.ts pattern)
// ----------------------------------------------------------------

import type { ApplyMutation } from '../usePageModel.ts';

export type ResolveImportPath = (targetPath: string) => Promise<ImportPaths>;

export type NodeClipboard = {
  node: Node;
  nodes?: Node[];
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
  ctx: { nodeId: string; className: string; label?: string; extendUndo?: UndoExtender },
): void {
  const clean = String(ctx.className || '').trim();
  if (!ctx.nodeId || !clean) return;
  deps.applyMutation((model) => addClass(model, ctx.nodeId, clean), {
    label: ctx.label ?? `Add class ${clean}`,
    immediate: true,
    extendUndo: ctx.extendUndo,
  });
}

export function setNodesHidden(
  deps: AddClassDeps,
  ctx: { nodeIds: readonly string[]; hidden: boolean },
): void {
  if (ctx.nodeIds.length === 0) return;
  deps.applyMutation((model) => setNodesHiddenModel(model, ctx.nodeIds, ctx.hidden), {
    label: ctx.hidden ? 'Hide element' : 'Show element',
    immediate: true,
  });
}

export function addOwnClasses(
  deps: AddClassDeps,
  ctx: {
    edits: readonly { nodeId: string; className: string }[];
    label?: string;
    extendUndo?: UndoExtender;
  },
): void {
  const edits = ctx.edits.flatMap((edit) => {
    const className = String(edit.className || '').trim();
    return edit.nodeId && className ? [{ nodeId: edit.nodeId, className }] : [];
  });
  if (edits.length === 0) return;
  deps.applyMutation((model) => {
    const result = addOwnClassesModel(model, edits);
    if (!result.skipped) return { model: result.model };
    const count = result.skipped;
    return {
      model: result.model,
      toast: {
        msg: `Add the element class yourself on ${count} element${count === 1 ? '' : 's'} — their class comes from code AtomCrafter can't edit safely.`,
        kind: 'info',
      },
    };
  }, {
    label: ctx.label ?? 'Edit styles',
    immediate: true,
    extendUndo: ctx.extendUndo,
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
  taken?: ReadonlySet<string>;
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
      const result = applyElementClassEdit({
        model,
        stylesheets: [],
        edit: {
          type: 'insert-component',
          name: insertable.name,
          target,
          importPaths: paths,
          ...(insertable.slots !== undefined ? { slots: insertable.slots } : {}),
          slotText: !!insertable.slotText,
          acceptsClass: insertable.acceptsClass === true,
        },
        taken: new Set(ctx.taken),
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
} & ElementClassSheetDeps;

export type PasteNodeContext = {
  clipboard: NodeClipboard;
  model: PageModel;
  selectedId: string | null;
  currentPagePath: string | null;
  insertables: ReadonlyArray<InsertableInfo>;
  taken?: ReadonlySet<string>;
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
  const planned = await planCopiedClasses(
    deps,
    model,
    {
      type: 'paste',
      node: clip.node,
      selectedId,
      resolvedImports: resolved,
      carriedImports,
      statements: carried.statements,
      insertables: [...insertables],
    },
    ctx.taken,
  );
  const picked: { id: string | null } = { id: null };
  deps.applyMutation(
    (m) => {
      const result = planned.apply(m);
      const id = result.nodeId;
      picked.id = id;
      if (!id) return { model: result.model };
      const inScope = loopVarsAt(result.model.nodes, id);
      const lost = (clip.vars || []).filter((v: string) => !inScope.includes(v));
      return stripBindingsAt(result.model, id, lost);
    },
    { label: `Paste ${nameOf(clip.node) || 'text'}`, immediate: true, extendUndo: planned.extendUndo },
  );
  if (picked.id) deps.setSelectedId(picked.id);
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
} & ElementClassSheetDeps;

export async function duplicateNode(
  deps: DuplicateNodeDeps,
  ctx: { model: PageModel; nodeId: string; taken?: ReadonlySet<string> },
): Promise<void> {
  const src = findNodeById(ctx.model.nodes, ctx.nodeId);
  if (!src) return;
  const refused = duplicateNodeModel(ctx.model, ctx.nodeId).toast;
  if (refused?.kind === 'error') {
    deps.applyMutation(() => ({ model: ctx.model, toast: refused }), {
      label: `Duplicate ${describeNode(ctx.model, ctx.nodeId)}`,
      immediate: true,
    });
    return;
  }
  const planned = await planCopiedClasses(deps, ctx.model, { type: 'duplicate', nodeId: ctx.nodeId }, ctx.taken);
  deps.applyMutation(
    (m) => {
      const result = planned.apply(m);
      return { model: result.model, ...(result.nodeId ? { suggestedNextId: result.nodeId } : {}) };
    },
    { label: `Duplicate ${describeNode(ctx.model, ctx.nodeId)}`, immediate: true, extendUndo: planned.extendUndo },
  );
}

// ----------------------------------------------------------------
// changeNodeKind
// ----------------------------------------------------------------

export type ChangeNodeKindDeps = {
  applyMutation: ApplyMutation;
  resolveImportPath: ResolveImportPath;
  readElementSheets?: () => Promise<readonly SheetText[]>;
  commitSheetEdits?: (
    before: readonly SheetText[],
    after: readonly SheetText[],
  ) => Promise<UndoExtender | undefined>;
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
  const acceptsClass = asset || comp?.acceptsClass !== false;
  const sheets = !acceptsClass && deps.readElementSheets ? await deps.readElementSheets() : [];
  const edit = {
    type: 'change-kind' as const,
    nodeId,
    name,
    insertables: [...insertables],
    ...(importPath ? { importPath } : {}),
    acceptsClass,
  };
  const preview = applyElementClassEdit({ model, stylesheets: sheets, edit });
  const extendUndo =
    !acceptsClass && deps.commitSheetEdits ? await deps.commitSheetEdits(sheets, preview.stylesheets) : undefined;
  deps.applyMutation(
    (m) => {
      const result = applyElementClassEdit({ model: m, stylesheets: sheets, edit });
      return {
        model: result.model,
        ...(result.notice ? { toast: { msg: result.notice, kind: 'info' as const } } : {}),
      };
    },
    { label: `Change ${describeNode(model, nodeId)} to ${name}`, immediate: true, extendUndo },
  );
  return true;
}

// ----------------------------------------------------------------
// changeLayout
// ----------------------------------------------------------------

export type LayoutInfo = { name: string; path: string; slots?: readonly string[] };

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
    deps.applyMutation(
      (m) => changeLayoutModel(m, choice, layout?.slots ? { declaredSlots: layout.slots } : {}),
      {
        label: choice ? `Change layout ${choice.name}` : 'Remove layout',
        immediate: true,
      },
    );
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
  deps.applyMutation(
    (m) => changeLayoutModel(m, choice, layout.slots ? { declaredSlots: layout.slots } : {}),
    {
      label: `Change layout ${layout.name}`,
      immediate: true,
    },
  );
}
