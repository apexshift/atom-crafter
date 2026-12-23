import { applyElementClassEdit } from '../../../../engine/page/elementClassEdit.ts';
import { classesIn } from '../../../../engine/page/elementClasses.ts';
import { duplicateNodes as duplicateNodesModel, uncoveredNodeIds } from '../../../../engine/page/structureBulk.ts';
import { isParent, nameOf, type Node } from '../../../../engine/page/node.ts';
import { describeNode, loopVarsAt } from '../../../../engine/page/pageModelQueries.ts';
import { namesUsedIn, neededFrontmatter } from '../../../../engine/page/frontmatterMove.ts';
import { stripBindingsAt, type ImportPaths, type PageModel } from '../../../../engine/page/pageModel.ts';
import type { ApplyMutation } from '../usePageModel.ts';
import {
  type CopyNodeDeps,
  type NodeClipboard,
  type PasteNodeDeps,
  type PasteNodeContext,
} from './structureEdits.ts';
import type { ElementClassSheetDeps } from './planCopiedClasses.ts';

export type CopyNodesContext = {
  model: PageModel;
  nodeIds: readonly string[];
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

function clonedNodes(model: PageModel, nodeIds: readonly string[]): Node[] {
  const out: Node[] = [];
  for (const id of uncoveredNodeIds(model, nodeIds)) {
    const node = findNodeById(model.nodes, id);
    if (node) out.push(structuredClone(node));
  }
  return out;
}

function tapeOf(random: () => number = Math.random) {
  const draws: number[] = [];
  let cursor = 0;
  return {
    random: () => {
      const saved = draws[cursor];
      if (saved !== undefined) {
        cursor += 1;
        return saved;
      }
      const value = random();
      draws.push(value);
      cursor += 1;
      return value;
    },
    rewind: () => {
      cursor = 0;
    },
  };
}

export function copyNodes(deps: CopyNodeDeps, ctx: CopyNodesContext): void {
  const nodes = clonedNodes(ctx.model, ctx.nodeIds);
  const first = nodes[0];
  if (!first) return;
  deps.setClipboard({
    node: first,
    nodes,
    vars: loopVarsAt(ctx.model.nodes, first.id),
    frontmatter: ctx.model.extraFrontmatter || '',
    imports: (ctx.model.imports || []).map((i) => ({ name: i.name, path: i.path })),
    pagePath: ctx.pagePath,
  });
  const label = nodes.length === 1 ? nameOf(first) || 'text' : `${nodes.length} elements`;
  deps.showToast(`Copied ${label}`, 'success');
}

export type DuplicateNodesDeps = {
  applyMutation: ApplyMutation;
  setSelectedIds?: (ids: readonly string[]) => void;
} & ElementClassSheetDeps;

export async function duplicateNodes(
  deps: DuplicateNodesDeps,
  ctx: { model: PageModel; nodeIds: readonly string[]; taken?: ReadonlySet<string> },
): Promise<void> {
  const ids = uncoveredNodeIds(ctx.model, ctx.nodeIds);
  if (ids.length === 0) return;
  const sheets = (await deps.readElementSheets?.()) ?? [];
  const tape = tapeOf();
  const planned = duplicateNodesModel({
    model: ctx.model,
    stylesheets: sheets,
    nodeIds: ids,
    random: tape.random,
    ...(ctx.taken !== undefined ? { taken: ctx.taken } : {}),
  });
  const extendUndo = await deps.commitSheetEdits?.(sheets, planned.stylesheets);
  tape.rewind();
  deps.applyMutation(
    (live) => {
      const result = live === ctx.model
        ? planned
        : duplicateNodesModel({
            model: live,
            stylesheets: sheets,
            nodeIds: ids,
            random: tape.random,
            ...(ctx.taken !== undefined ? { taken: ctx.taken } : {}),
          });
      return {
        model: result.model,
        ...(result.nodeId ? { suggestedNextId: result.nodeIds.at(-1) ?? result.nodeId } : {}),
      };
    },
    {
      label: ids.length === 1 ? `Duplicate ${describeNode(ctx.model, ids[0] ?? '')}` : 'Duplicate',
      immediate: true,
      extendUndo,
    },
  );
  if (planned.nodeIds.length > 0) deps.setSelectedIds?.(planned.nodeIds);
}

export function clipboardNodes(clip: NodeClipboard): Node[] {
  if (clip.nodes && clip.nodes.length > 0) return [...clip.nodes];
  return [clip.node];
}

export async function pasteNodes(
  deps: PasteNodeDeps,
  ctx: PasteNodeContext,
): Promise<void> {
  const nodes = clipboardNodes(ctx.clipboard);
  const names = namesUsedIn(nodes);
  const knows = (nm: string) =>
    ctx.model.imports.some((i) => i.name === nm) ||
    new RegExp(`\\b${nm.replace(/\$/g, '\\$')}\\b`).test(ctx.model.extraFrontmatter || '');
  const missing = [...names].filter((nm) => !knows(nm));
  const resolved: { name: string; paths: ImportPaths }[] = [];
  const byScan = new Set<string>();
  for (const nm of missing) {
    const target = ctx.insertables.find((c) => c.name === nm);
    if (target?.path) {
      byScan.add(nm);
      resolved.push({ name: nm, paths: await deps.resolveImportPath(target.path) });
    }
  }
  const clip = ctx.clipboard;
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
      if (ctx.currentPagePath) {
        const rb = await deps.pageRepo.rebaseImport({
          fromPagePath: clip.pagePath,
          toPagePath: ctx.currentPagePath,
          spec: imp.path,
        });
        if (rb.ok) nextPath = rb.value.path;
      }
    }
    carriedImports.push({ name: imp.name, path: nextPath || imp.path || '' });
  }
  const sheets = (await deps.readElementSheets?.()) ?? [];
  const tape = tapeOf();
  const pasteOne = (
    model: PageModel,
    stylesheets: typeof sheets,
    node: Node,
    selectedId: string | null,
    taken: ReadonlySet<string> | undefined,
  ) =>
    applyElementClassEdit({
      model,
      stylesheets,
      edit: {
        type: 'paste',
        node,
        selectedId,
        resolvedImports: resolved,
        carriedImports,
        statements: carried.statements,
        insertables: [...ctx.insertables],
      },
      random: tape.random,
      ...(taken !== undefined ? { taken } : {}),
    });
  let model = ctx.model;
  let stylesheets = sheets;
  let selectedId = ctx.selectedId;
  let taken = ctx.taken ? new Set(ctx.taken) : undefined;
  const copies: string[] = [];
  for (const node of nodes) {
    const result = pasteOne(model, stylesheets, node, selectedId, taken);
    stylesheets = [...result.stylesheets];
    const id = result.nodeId;
    if (id) {
      copies.push(id);
      const lost = (clip.vars || []).filter((v) => !loopVarsAt(result.model.nodes, id).includes(v));
      model = stripBindingsAt(result.model, id, lost).model;
      selectedId = id;
    } else {
      model = result.model;
    }
    taken = new Set(classesIn(model.nodes));
  }
  const extendUndo = await deps.commitSheetEdits?.(sheets, stylesheets);
  tape.rewind();
  const plannedModel = model;
  const picked: { id: string | null } = { id: copies.at(-1) ?? null };
  deps.applyMutation(
    (live) => {
      if (live === ctx.model) return { model: plannedModel };
      let next = live;
      let sel = ctx.selectedId;
      let last: string | null = null;
      let liveTaken = ctx.taken ? new Set(ctx.taken) : undefined;
      let liveSheets = sheets;
      for (const node of nodes) {
        const result = pasteOne(next, liveSheets, node, sel, liveTaken);
        liveSheets = [...result.stylesheets];
        const id = result.nodeId;
        last = id;
        if (id) {
          const lost = (clip.vars || []).filter((v) => !loopVarsAt(result.model.nodes, id).includes(v));
          next = stripBindingsAt(result.model, id, lost).model;
          sel = id;
        } else {
          next = result.model;
        }
        liveTaken = new Set(classesIn(next.nodes));
      }
      picked.id = last;
      return { model: next };
    },
    {
      label: nodes.length === 1 ? `Paste ${nameOf(nodes[0]!) || 'text'}` : `Paste ${nodes.length} elements`,
      immediate: true,
      extendUndo,
    },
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
