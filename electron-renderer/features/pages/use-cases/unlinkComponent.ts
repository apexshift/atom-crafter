// consumer: unlink-component page use-case — read, rebase, apply rewrite, toast (#701)
import type { PageModel, Toast } from '../../../../engine/page/pageModel.ts';
import { unlinkComponent, type UnlinkResult } from '../../../../engine/page/unlinkComponent.ts';
import type { PageRepo } from '../../../platform/pageRepo.ts';
import {
  canUnlinkNode,
  countInstancesOf,
  nodeAt,
  type PageNodeContext,
} from './eligibility.ts';

import type { ApplyMutation } from '../usePageModel.ts';
import { acceptsClassIn, classesIn, elementClassRenames } from '../../../../engine/page/elementClasses.ts';
import type { CopyClassSheets, ImportElementSheet, InsertableInfo } from './structureEdits.ts';

export type UnlinkConfirm = (opts: {
  title: string;
  body: string;
  confirmLabel: string;
  danger: boolean;
}) => Promise<unknown>;

export type ResolveImport = (req: {
  projectPath: string;
  fromFile: string;
  spec: string;
}) => Promise<{ ok: true; value: unknown } | { ok: false; error?: { message: string } }>;

export type UnlinkCollaborators = {
  applyMutation: ApplyMutation;
  pageRepo: Pick<PageRepo, 'read' | 'rebaseImport'>;
  resolveImport: ResolveImport;
  showToast: (msg: string, kind: Toast['kind']) => void;
  setSelectedId: (id: string) => void;
  confirm: UnlinkConfirm;
  copyClassSheets: CopyClassSheets;
  importElementSheet: ImportElementSheet;
};

export type UnlinkContext = PageNodeContext & {
  hostPath: string | null;
  projectPath: string | null;
  scanComponents: ReadonlyArray<{ name?: string; path?: string }>;
  scanLayouts: ReadonlyArray<{ name?: string; path?: string }>;
  insertables: ReadonlyArray<InsertableInfo>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

function isPageReadResult(value: unknown): value is { editable: boolean; model?: unknown } {
  return isRecord(value) && typeof value.editable === 'boolean';
}

function isPageModel(value: unknown): value is PageModel {
  return isRecord(value) && Array.isArray(value.nodes);
}

export async function unlinkComponentInstance(
  deps: UnlinkCollaborators,
  ctx: UnlinkContext,
): Promise<void> {
  if (!canUnlinkNode(ctx) || !ctx.model) return;
  const node = nodeAt(ctx);
  if (node?.kind !== 'component' || !ctx.hostPath) return;

  const spec = (ctx.model.imports || []).find((i) => i.name === node.name)?.path;
  let file: string | null = null;
  if (spec) {
    if (!ctx.projectPath) return;
    const rr = await deps.resolveImport({
      projectPath: ctx.projectPath,
      fromFile: ctx.hostPath,
      spec,
    });
    file =
      rr.ok && isRecord(rr.value) && typeof rr.value.path === 'string' ? rr.value.path : null;
  }
  file =
    file ||
    ctx.scanComponents.find((c) => c.name === node.name)?.path ||
    ctx.scanLayouts.find((l) => l.name === node.name)?.path ||
    null;
  if (!file || !/\.astro$/i.test(file)) {
    deps.showToast(
      `<${node.name}> isn't an Astro file, so there is no markup to unlink it to.`,
      'error',
    );
    return;
  }

  const rf = await deps.pageRepo.read(file);
  const readVal = rf.ok && isPageReadResult(rf.value) ? rf.value : null;
  if (!readVal?.editable || !isPageModel(readVal.model) || !ctx.hostPath) {
    deps.showToast(`Couldn't read <${node.name}> to unlink it.`, 'error');
    return;
  }
  const cm = readVal.model;
  const imports: PageModel['imports'] = [];
  for (const imp of cm.imports || []) {
    const rb = await deps.pageRepo.rebaseImport({
      fromPagePath: file,
      toPagePath: ctx.hostPath,
      spec: imp.path,
    });
    const nextPath = rb.ok && typeof rb.value.path === 'string' ? rb.value.path : imp.path;
    imports.push({ ...imp, path: nextPath });
  }

  const others = countInstancesOf(ctx.model.nodes, node.name || '') - 1;
  if (
    !(await deps.confirm({
      title: `Unlink ${node.name}?`,
      body:
        `This replaces <${node.name}> with its own markup, styles and script, so it no longer follows changes to ${node.name}.` +
        (others > 0
          ? ` The other ${others === 1 ? 'instance keeps' : `${others} instances keep`} using the component.`
          : '') +
        ' You can undo it right after.',
      confirmLabel: 'Unlink',
      danger: true,
    }))
  ) {
    return;
  }

  const options = {
    instanceId: ctx.nodeId,
    component: cm,
    imports,
    renames: elementClassRenames(cm.nodes, classesIn([...ctx.model.nodes, ...cm.nodes])),
    acceptsClass: acceptsClassIn(ctx.insertables),
  };
  const refused = unlinkComponent(ctx.model, options).error !== undefined;
  const extendUndo = options.renames.size && !refused ? await deps.copyClassSheets(options.renames) : undefined;
  const unlinkBox: { outcome: UnlinkResult | null } = { outcome: null };
  deps.applyMutation(
    (m) => {
      const result = unlinkComponent(m, options);
      unlinkBox.outcome = result;
      if (result.error) return { model: result.model, toast: { msg: result.error, kind: 'error' } };
      return { model: extendUndo ? deps.importElementSheet(result.model) : result.model };
    },
    { label: `Unlink ${node.name}`, immediate: true, extendUndo },
  );
  const outcome = unlinkBox.outcome;
  if (!outcome || outcome.error) return;
  if (outcome.nodeIds.length) deps.setSelectedId(outcome.nodeIds[0]);
  deps.showToast(
    outcome.warnings.length
      ? `Unlinked ${node.name}. ${outcome.warnings.join(' ')}`
      : `Unlinked ${node.name}`,
    outcome.warnings.length ? 'error' : 'success',
  );
}
