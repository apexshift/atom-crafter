// @vitest-environment node
// Convert + unlink page use-cases (#701): eligibility queries and injected
// collaborators. Tests must not import the compositor.

import { describe, expect, test, vi } from 'vitest';
import { canConvertNode, canUnlinkNode } from '../../electron-renderer/features/pages/use-cases/eligibility.ts';
import { convertToComponent } from '../../electron-renderer/features/pages/use-cases/convertToComponent.ts';
import { unlinkComponentInstance } from '../../electron-renderer/features/pages/use-cases/unlinkComponent.ts';
import type { Node, PageModel } from '../../engine/page/pageModel.ts';
import type { UnlinkCollaborators, UnlinkContext } from '../../electron-renderer/features/pages/use-cases/unlinkComponent.ts';
import type { ApplyMutation } from '../../electron-renderer/features/pages/usePageModel.ts';
import { decodePageRead } from '../../electron-renderer/platform/pageRepo.ts';
import type { ComponentNode, ElementNode } from '../../engine/page/node';

type UnlinkHarness = {
  applyMutation: ReturnType<typeof vi.fn<(run: Parameters<ApplyMutation>[0], opts?: Parameters<ApplyMutation>[1]) => void>>;
  showToast: ReturnType<typeof vi.fn<(msg: string, kind: 'info' | 'error' | 'success') => void>>;
  setSelectedId: ReturnType<typeof vi.fn<(id: string) => void>>;
  confirm: ReturnType<typeof vi.fn<(opts: { title: string; body: string; confirmLabel: string; danger: boolean }) => Promise<unknown>>>;
  resolveImport: ReturnType<typeof vi.fn<(req: { projectPath: string; fromFile: string; spec: string }) => Promise<{ ok: true; value: unknown } | { ok: false }>>>;
  pageRepo: {
    read: ReturnType<typeof vi.fn<(payload: string) => Promise<{ ok: true; value: { editable: boolean; model?: PageModel | null } }>>>;
    rebaseImport: ReturnType<typeof vi.fn<(payload: { fromPagePath: string; toPagePath: string; spec?: string }) => Promise<{ ok: true; value: { path: string } }>>>;
  };
};

function asCollaborators(d: UnlinkHarness): UnlinkCollaborators {
  return {
    applyMutation: (run, opts) => d.applyMutation(run, opts),
    pageRepo: {
      read: async (payload) => {
        const r = await d.pageRepo.read(payload);
        return { ok: true, value: decodePageRead(r.value) };
      },
      rebaseImport: (payload) => d.pageRepo.rebaseImport(payload),
    },
    resolveImport: (req) => d.resolveImport(req),
    showToast: (msg, kind) => d.showToast(msg, kind),
    setSelectedId: (id) => d.setSelectedId(id),
    confirm: (opts) => d.confirm(opts),
  };
}

function model(nodes: Node[], extra: Partial<PageModel> = {}): PageModel {
  return { nodes, imports: [], ...extra };
}

function element(id: string, extra: Partial<ElementNode> = {}): Node {
  return { id, kind: 'element', name: 'div', children: [], ...extra };
}

function component(id: string, extra: Partial<ComponentNode> = {}): Node {
  return { id, kind: 'component', name: 'Button', children: [], ...extra };
}

describe('canConvertNode', () => {
  const tree = model([element('hero'), component('card')]);

  test.each([
    {
      name: 'an element on an editable page',
      ctx: { editable: true, model: tree, nodeId: 'hero' },
      expected: true,
    },
    {
      name: 'a component instance on an editable page',
      ctx: { editable: true, model: tree, nodeId: 'card' },
      expected: true,
    },
    {
      name: 'a layout sentinel',
      ctx: { editable: true, model: tree, nodeId: 'layout' },
      expected: false,
    },
    {
      name: 'a frontmatter sentinel',
      ctx: { editable: true, model: tree, nodeId: 'frontmatter' },
      expected: false,
    },
    {
      name: 'a missing node',
      ctx: { editable: true, model: tree, nodeId: 'ghost' },
      expected: false,
    },
    {
      name: 'an empty node id',
      ctx: { editable: true, model: tree, nodeId: '' },
      expected: false,
    },
    {
      name: 'a non-editable page',
      ctx: { editable: false, model: tree, nodeId: 'hero' },
      expected: false,
    },
    {
      name: 'a missing page model',
      ctx: { editable: true, model: null, nodeId: 'hero' },
      expected: false,
    },
    {
      name: 'a text node',
      ctx: {
        editable: true,
        model: model([{ id: 'copy', kind: 'text', value: 'Hi' }]),
        nodeId: 'copy',
      },
      expected: false,
    },
  ])('$name', ({ ctx, expected }) => {
    expect(canConvertNode(ctx)).toBe(expected);
  });
});

describe('canUnlinkNode', () => {
  const tree = model([
    component('btn'),
    component('dyn', { dynamicTag: true }),
    component('img', { astroAsset: true }),
    element('wrap'),
  ]);

  test.each([
    {
      name: 'a component instance on an editable page',
      ctx: { editable: true, model: tree, nodeId: 'btn' },
      expected: true,
    },
    {
      name: 'a dynamic-tag instance',
      ctx: { editable: true, model: tree, nodeId: 'dyn' },
      expected: false,
    },
    {
      name: 'an Astro-asset instance',
      ctx: { editable: true, model: tree, nodeId: 'img' },
      expected: false,
    },
    {
      name: 'an element',
      ctx: { editable: true, model: tree, nodeId: 'wrap' },
      expected: false,
    },
    {
      name: 'a missing node',
      ctx: { editable: true, model: tree, nodeId: 'ghost' },
      expected: false,
    },
    {
      name: 'a non-editable page',
      ctx: { editable: false, model: tree, nodeId: 'btn' },
      expected: false,
    },
    {
      name: 'a missing page model',
      ctx: { editable: true, model: null, nodeId: 'btn' },
      expected: false,
    },
    {
      name: 'the page layout',
      ctx: {
        editable: true,
        model: model([component('layout', { name: 'Base' })]),
        nodeId: 'layout',
      },
      expected: false,
    },
  ])('$name', ({ ctx, expected }) => {
    expect(canUnlinkNode(ctx)).toBe(expected);
  });
});

describe('convertToComponent', () => {
  const tree = model([element('hero'), component('card')]);

  test('selects the node and opens the create-component request when eligible', () => {
    const setSelectedId = vi.fn();
    const requestConvert = vi.fn();
    convertToComponent(
      { setSelectedId, requestConvert },
      { editable: true, model: tree, nodeId: 'hero' },
    );
    expect(setSelectedId).toHaveBeenCalledWith('hero');
    expect(requestConvert).toHaveBeenCalledTimes(1);
  });

  test('does nothing when convert is ineligible', () => {
    const setSelectedId = vi.fn();
    const requestConvert = vi.fn();
    convertToComponent(
      { setSelectedId, requestConvert },
      { editable: true, model: tree, nodeId: 'layout' },
    );
    expect(setSelectedId).not.toHaveBeenCalled();
    expect(requestConvert).not.toHaveBeenCalled();
  });
});

describe('unlinkComponentInstance', () => {
  const hostPath = '/proj/src/pages/index.astro';
  const componentPath = '/proj/src/components/Button.astro';
  const page = model(
    [component('btn')],
    { imports: [{ name: 'Button', path: '../components/Button.astro' }] },
  );
  const componentModel = model([element('root', { name: 'a' })]);

  function ctx(extra: Partial<UnlinkContext> = {}): UnlinkContext {
    return {
      nodeId: 'btn',
      editable: true,
      model: page,
      hostPath,
      projectPath: '/proj',
      scanComponents: [{ name: 'Button', path: componentPath }],
      scanLayouts: [],
      ...extra,
    };
  }

  function deps(extra: Partial<UnlinkHarness> = {}): UnlinkHarness {
    return {
      applyMutation: vi.fn((run: Parameters<ApplyMutation>[0]) => {
        run(page);
      }),
      pageRepo: {
        read: vi.fn(async () => ({
          ok: true as const,
          value: { editable: true, model: componentModel, source: '' },
        })),
        rebaseImport: vi.fn(async ({ spec }: { spec?: string }) => ({
          ok: true as const,
          value: { path: spec ?? './x' },
        })),
      },
      resolveImport: vi.fn(async () => ({
        ok: true as const,
        value: { path: componentPath },
      })),
      showToast: vi.fn(),
      setSelectedId: vi.fn(),
      confirm: vi.fn(async () => true),
      ...extra,
    };
  }

  function runUnlink(d: UnlinkHarness, context: UnlinkContext = ctx()) {
    return unlinkComponentInstance(asCollaborators(d), context);
  }

  test('does nothing when unlink is ineligible', async () => {
    const d = deps();
    await runUnlink(d, ctx({ nodeId: 'ghost' }));
    expect(d.pageRepo.read).not.toHaveBeenCalled();
    expect(d.confirm).not.toHaveBeenCalled();
    expect(d.applyMutation).not.toHaveBeenCalled();
    expect(d.showToast).not.toHaveBeenCalled();
  });

  test('toasts when the component is not an Astro file', async () => {
    const d = deps({
      resolveImport: vi.fn(async () => ({ ok: true as const, value: { path: '/proj/src/components/Button.tsx' } })),
    });
    await runUnlink(
      d,
      ctx({ scanComponents: [{ name: 'Button', path: '/proj/src/components/Button.tsx' }] }),
    );
    expect(d.showToast).toHaveBeenCalledWith(
      "<Button> isn't an Astro file, so there is no markup to unlink it to.",
      'error',
    );
    expect(d.confirm).not.toHaveBeenCalled();
    expect(d.applyMutation).not.toHaveBeenCalled();
  });

  test('toasts when the component file cannot be read, without asking to confirm', async () => {
    const d = deps({
      pageRepo: {
        read: vi.fn(async () => ({ ok: true as const, value: { editable: false, model: null } })),
        rebaseImport: vi.fn(),
      },
    });
    await runUnlink(d);
    expect(d.showToast).toHaveBeenCalledWith("Couldn't read <Button> to unlink it.", 'error');
    expect(d.confirm).not.toHaveBeenCalled();
    expect(d.applyMutation).not.toHaveBeenCalled();
  });

  test('does not apply when the editor declines the confirm', async () => {
    const d = deps({ confirm: vi.fn(async () => false) });
    await runUnlink(d);
    expect(d.confirm).toHaveBeenCalled();
    expect(d.applyMutation).not.toHaveBeenCalled();
  });

  test('asks only after the component is readable', async () => {
    const d = deps();
    await runUnlink(d);
    const readOrder = d.pageRepo.read.mock.invocationCallOrder[0];
    const confirmOrder = d.confirm.mock.invocationCallOrder[0];
    expect(readOrder).toBeLessThan(confirmOrder);
  });

  test('applies the rewrite, selects the first inlined node, and toasts success', async () => {
    const d = deps();
    await runUnlink(d);
    expect(d.applyMutation).toHaveBeenCalledWith(expect.any(Function), { label: 'Unlink Button', immediate: true });
    const run = d.applyMutation.mock.calls[0]?.[0];
    const next = run ? run(page).model : null;
    expect(next?.nodes.some((n) => n.kind === 'component' && n.name === 'Button')).toBe(false);
    expect(next?.nodes.some((n) => n.kind === 'element' && n.name === 'a')).toBe(true);
    expect(d.setSelectedId).toHaveBeenCalledTimes(1);
    expect(typeof d.setSelectedId.mock.calls[0]?.[0]).toBe('string');
    expect(d.showToast).toHaveBeenCalledWith('Unlinked Button', 'success');
  });

  test('rebases component imports through the page repository', async () => {
    const imported = model(
      [element('root', { name: 'a' })],
      { imports: [{ name: 'Icon', path: './Icon.astro' }] },
    );
    const d = deps({
      pageRepo: {
        read: vi.fn(async () => ({
          ok: true as const,
          value: { editable: true, model: imported, source: '' },
        })),
        rebaseImport: vi.fn(async () => ({
          ok: true as const,
          value: { path: '../components/Icon.astro' },
        })),
      },
    });
    await runUnlink(d);
    expect(d.pageRepo.rebaseImport).toHaveBeenCalledWith({
      fromPagePath: componentPath,
      toPagePath: hostPath,
      spec: './Icon.astro',
    });
  });
});
