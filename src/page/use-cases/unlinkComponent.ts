// consumer: unlink-component page use-case — read, rebase, apply rewrite, toast (#701)
import type { PageModel, Toast } from '../pageModel.ts';
import { unlinkComponent, type UnlinkResult } from '../unlinkComponent.ts';
import type { PageRepo } from '../../repos/pageRepo.ts';
import {
  canUnlinkNode,
  countInstancesOf,
  nodeAt,
  type PageNodeContext,
} from './eligibility.ts';

export type ApplyMutation = (
  run: (model: PageModel) => { model: PageModel; toast?: Toast; suggestedNextId?: string },
  opts?: { immediate?: boolean | 'live'; coalesceKey?: string | null; nodeId?: string },
) => void;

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
};

export type UnlinkContext = PageNodeContext & {
  hostPath: string | null;
  projectPath: string | null;
  scanComponents: ReadonlyArray<{ name?: string; path?: string }>;
  scanLayouts: ReadonlyArray<{ name?: string; path?: string }>;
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

  const unlinkBox: { outcome: UnlinkResult | null } = { outcome: null };
  deps.applyMutation(
    (m) => {
      const result = unlinkComponent(m, {
        instanceId: ctx.nodeId,
        component: cm,
        imports,
      });
      unlinkBox.outcome = result;
      return result.error
        ? { model: result.model, toast: { msg: result.error, kind: 'error' } }
        : { model: result.model };
    },
    { immediate: true },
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
