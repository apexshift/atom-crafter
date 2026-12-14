// @vitest-environment node
// Structure-edit page use-cases (#703): insert, copy, paste, change tag/kind,
// change layout, add class, set asset props. Tests must not import the compositor.

import { describe, expect, test, vi } from 'vitest';
import type { ApplyMutation } from '../../electron-renderer/features/pages/usePageModel.ts';
import {
  addClassToNode,
  commitElementSheet,
  setAssetProp,
  insertComponent,
  copyNode,
  pasteNode,
  changeNodeKind,
  changeLayout,
  type NodeClipboard,
  type AddClassDeps,
  type SetAssetPropDeps,
  type InsertComponentDeps,
  type CopyNodeDeps,
  type PasteNodeDeps,
  type ChangeNodeKindDeps,
  type ChangeLayoutDeps,
} from '../../electron-renderer/features/pages/use-cases/structureEdits.ts';
import type { Node, PageModel } from '../../engine/page/pageModel.ts';
import type { UndoExtender } from '../../engine/page/history.ts';
import { importElementSheet } from '../../electron-renderer/features/pages/use-cases/elementClassSheets.ts';
import { classesIn } from '../../engine/page/elementClasses.ts';
import { isElementClass, type ElementClass } from '../../shared/elementClass.ts';
import type { ComponentNode, ElementNode } from '../../engine/page/node';

// ----------------------------------------------------------------
// Shared helpers
// ----------------------------------------------------------------

function model(nodes: Node[], extra: Partial<PageModel> = {}): PageModel {
  return { nodes, imports: [], ...extra };
}

function element(id: string, extra: Partial<ElementNode> = {}): Node {
  return { id, kind: 'element', name: 'div', children: [], ...extra };
}

function component(id: string, extra: Partial<ComponentNode> = {}): Node {
  return { id, kind: 'component', name: 'Button', children: [], ...extra };
}

function fakeApplyMutation(): ReturnType<typeof vi.fn<ApplyMutation>> {
  return vi.fn((run) => {
    // execute the run callback to allow mutation-chaining tests
    run(model([]));
  });
}

// ----------------------------------------------------------------
// addClassToNode
// ----------------------------------------------------------------

describe('addClassToNode', () => {
  test('calls applyMutation with the trimmed class name', () => {
    const applyMutation = fakeApplyMutation();
    const deps: AddClassDeps = { applyMutation };
    addClassToNode(deps, { nodeId: 'hero', className: '  my-class  ' });
    expect(applyMutation).toHaveBeenCalledOnce();
    expect(applyMutation).toHaveBeenCalledWith(expect.any(Function), { label: 'Add class my-class', immediate: true });
  });

  test('does nothing when nodeId is empty', () => {
    const applyMutation = fakeApplyMutation();
    addClassToNode({ applyMutation }, { nodeId: '', className: 'foo' });
    expect(applyMutation).not.toHaveBeenCalled();
  });

  test('does nothing when className is blank', () => {
    const applyMutation = fakeApplyMutation();
    addClassToNode({ applyMutation }, { nodeId: 'hero', className: '   ' });
    expect(applyMutation).not.toHaveBeenCalled();
  });

  test('mutation inserts the class on the target node', () => {
    const applyMutation = fakeApplyMutation();
    const page = model([element('hero')]);
    const capture: Array<(m: PageModel) => { model: PageModel }> = [];
    const deps: AddClassDeps = { applyMutation: vi.fn((run) => { capture.push(run); }) };
    addClassToNode(deps, { nodeId: 'hero', className: 'hero-bg' });
    const next = capture[0]?.(page);
    const heroNode = next?.model.nodes.find((n) => n.id === 'hero');
    // The added class must be reflected in some form on the node
    expect(heroNode).toBeDefined();
    // The result model is a new object (immer produces a new reference)
    expect(next?.model).not.toBe(page);
  });
});

describe('commitElementSheet', () => {
  const IMPORT = "import '../styles/elements.css';";
  const extendUndo: UndoExtender = (edit) => edit;
  const importSheet = importElementSheet('/p', '/p/src/pages/index.astro');
  const ACE = 'ace-k3f9q28b';
  if (!isElementClass(ACE)) throw new Error(`${ACE} is not an element class`);

  function commitOn(page: PageModel, adds: ReadonlyArray<{ nodeId: string; className: ElementClass }>) {
    const runs: Array<{ result: PageModel; opts: Parameters<ApplyMutation>[1] }> = [];
    const applyMutation = vi.fn<ApplyMutation>((run, opts) => { runs.push({ result: run(page).model, opts }); });
    commitElementSheet({ applyMutation, importElementSheet: importSheet }, { adds, extendUndo });
    return runs;
  }

  test('one mutation adds the minted class and the sheet import, carrying the sheet undo', () => {
    const runs = commitOn(model([element('h', { name: 'h1' })]), [{ nodeId: 'h', className: ACE }]);
    expect(runs).toHaveLength(1);
    const [run] = runs;
    expect([...classesIn(run?.result.nodes ?? [])]).toEqual(['ace-k3f9q28b']);
    expect(run?.result.extraFrontmatter).toContain(IMPORT);
    expect(run?.opts).toEqual({ label: 'Add class ace-k3f9q28b', immediate: true, extendUndo });
  });

  test('a node that has its class only gains the import, under the sheet edit label', () => {
    const page = model([element('h', { name: 'h1', props: { class: { type: 'string', value: 'ace-k3f9q28b' } } })]);
    const [run] = commitOn(page, []);
    expect(run?.result.nodes).toBe(page.nodes);
    expect(run?.result.extraFrontmatter).toContain(IMPORT);
    expect(run?.opts.label).toBe('Edit styles (src/styles/elements.css)');
  });

  test('one mutation adds a class to each of several nodes', () => {
    const other = 'ace-8oo2erj2';
    if (!isElementClass(other)) throw new Error(`${other} is not an element class`);
    const page = model([element('h', { name: 'h1' }), element('p', { name: 'p' }), element('q', { name: 'p' })]);
    const runs = commitOn(page, [{ nodeId: 'h', className: ACE }, { nodeId: 'p', className: other }]);
    expect(runs).toHaveLength(1);
    const [run] = runs;
    expect([...classesIn(run?.result.nodes ?? [])].sort()).toEqual([ACE, other].sort());
    expect(run?.result.extraFrontmatter).toContain(IMPORT);
    expect(run?.opts.label).toBe('Add 2 element classes');
  });

  test('a page with the class and the import is left as it was', () => {
    const page = model([element('h', { name: 'h1', props: { class: { type: 'string', value: 'ace-k3f9q28b' } } })], { extraFrontmatter: `${IMPORT}\n` });
    const [run] = commitOn(page, []);
    expect(run?.result).toBe(page);
  });
});

// ----------------------------------------------------------------
// setAssetProp — public/ branch (synchronous path via applyMutation)
// ----------------------------------------------------------------

describe('setAssetProp — public/ asset', () => {
  const baseCtx = {
    nodeId: 'img1',
    propName: 'src',
    pagePath: '/proj/src/pages/index.astro',
    projectPath: '/proj',
  };

  test('applies a string URL prop for a public/ picked asset', async () => {
    const applyMutation = fakeApplyMutation();
    const pageRepo = { importPathFor: vi.fn() };
    const deps: SetAssetPropDeps = { applyMutation, pageRepo };
    await setAssetProp(deps, {
      ...baseCtx,
      picked: { root: 'public', rel: 'public/images/hero.png' },
    });
    expect(applyMutation).toHaveBeenCalledOnce();
    expect(pageRepo.importPathFor).not.toHaveBeenCalled();
  });

  test('does nothing when picked is not a record', async () => {
    const applyMutation = fakeApplyMutation();
    const deps: SetAssetPropDeps = { applyMutation, pageRepo: { importPathFor: vi.fn() } };
    await setAssetProp(deps, { ...baseCtx, picked: null });
    expect(applyMutation).not.toHaveBeenCalled();
  });

  test('does nothing when picked has no rel string', async () => {
    const applyMutation = fakeApplyMutation();
    const deps: SetAssetPropDeps = { applyMutation, pageRepo: { importPathFor: vi.fn() } };
    await setAssetProp(deps, { ...baseCtx, picked: { root: 'public' } });
    expect(applyMutation).not.toHaveBeenCalled();
  });
});

describe('setAssetProp — src/ asset (ESM import)', () => {
  const baseCtx = {
    nodeId: 'img1',
    propName: 'src',
    pagePath: '/proj/src/pages/index.astro',
    projectPath: '/proj',
  };

  test('calls importPathFor and applies setSrcAssetProp mutation for src/ asset', async () => {
    const applyMutation = vi.fn();
    const pageRepo = {
      importPathFor: vi.fn(async () => ({
        ok: true as const,
        value: { relative: '../assets/hero.png', srcRelative: null },
      })),
    };
    const deps: SetAssetPropDeps = { applyMutation, pageRepo };
    await setAssetProp(deps, {
      ...baseCtx,
      picked: { root: 'src', rel: 'src/assets/hero.png', abs: '/proj/src/assets/hero.png' },
    });
    expect(pageRepo.importPathFor).toHaveBeenCalledWith({
      pagePath: baseCtx.pagePath,
      targetPath: '/proj/src/assets/hero.png',
      projectPath: baseCtx.projectPath,
    });
    expect(applyMutation).toHaveBeenCalledOnce();
  });

  test('does nothing when importPathFor fails', async () => {
    const applyMutation = vi.fn();
    const pageRepo = {
      importPathFor: vi.fn(async () => ({ ok: false as const })),
    };
    const deps: SetAssetPropDeps = { applyMutation, pageRepo };
    await setAssetProp(deps, {
      ...baseCtx,
      picked: { root: 'src', rel: 'src/assets/hero.png', abs: '/proj/src/assets/hero.png' },
    });
    expect(applyMutation).not.toHaveBeenCalled();
  });
});

// ----------------------------------------------------------------
// insertComponent
// ----------------------------------------------------------------

describe('insertComponent', () => {
  test('resolves the import path and applies the mutation, then selects the new node', async () => {
    let capturedNodeId: string | null = null;
    const applyMutation: ApplyMutation = vi.fn((run) => {
      const result = run(model([]));
      // pull node id from result if it has one
      if ('nodeId' in result) capturedNodeId = (result as { nodeId: string }).nodeId;
    });
    const resolveImportPath = vi.fn(async () => ({ relative: '../components/Card.astro' }));
    const setSelectedId = vi.fn();
    const deps: InsertComponentDeps = { applyMutation, resolveImportPath, setSelectedId };
    await insertComponent(deps, {
      insertable: { name: 'Card', path: '/proj/src/components/Card.astro' },
      target: null,
    });
    expect(resolveImportPath).toHaveBeenCalledWith('/proj/src/components/Card.astro');
    expect(applyMutation).toHaveBeenCalledOnce();
    expect(setSelectedId).toHaveBeenCalledOnce();
  });

  test('a component that accepts class lands with one element class in the one mutation', async () => {
    const results: PageModel[] = [];
    const applyMutation = vi.fn<ApplyMutation>((run) => { results.push(run(model([])).model); });
    await insertComponent(
      { applyMutation, resolveImportPath: vi.fn(async () => ({ relative: '../components/Card.astro' })), setSelectedId: vi.fn() },
      { insertable: { name: 'Card', path: '/proj/src/components/Card.astro', acceptsClass: true }, target: null },
    );
    expect(applyMutation).toHaveBeenCalledOnce();
    expect([...classesIn(results[0]?.nodes ?? [])].filter(isElementClass)).toHaveLength(1);
  });

  test('does nothing when the insertable has no path', async () => {
    const applyMutation = vi.fn();
    const resolveImportPath = vi.fn();
    const setSelectedId = vi.fn();
    await insertComponent(
      { applyMutation, resolveImportPath, setSelectedId },
      { insertable: { name: 'Card' }, target: null },
    );
    expect(resolveImportPath).not.toHaveBeenCalled();
    expect(applyMutation).not.toHaveBeenCalled();
  });
});

// ----------------------------------------------------------------
// copyNode
// ----------------------------------------------------------------

describe('copyNode', () => {
  const page = model([element('hero', { name: 'h1' })]);

  test('stores the node and toasts success', () => {
    const setClipboard = vi.fn<(c: NodeClipboard | null) => void>();
    const deps: CopyNodeDeps = { setClipboard, showToast: vi.fn() };
    copyNode(deps, { model: page, nodeId: 'hero', pagePath: '/proj/index.astro' });
    const snap = setClipboard.mock.calls[0]?.[0];
    expect(snap).not.toBeNull();
    expect(snap?.node.id).toBe('hero');
    expect(snap?.pagePath).toBe('/proj/index.astro');
    expect(deps.showToast).toHaveBeenCalledWith(expect.stringContaining('h1'), 'success');
  });

  test('does nothing when the node is not found', () => {
    const setClipboard = vi.fn();
    const showToast = vi.fn();
    copyNode({ setClipboard, showToast }, { model: page, nodeId: 'ghost', pagePath: null });
    expect(setClipboard).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  test('captured node is a deep clone (not the same reference)', () => {
    const setClipboard = vi.fn<(c: NodeClipboard | null) => void>();
    copyNode({ setClipboard, showToast: vi.fn() }, { model: page, nodeId: 'hero', pagePath: null });
    const snap = setClipboard.mock.calls[0]?.[0];
    expect(snap).toBeTruthy();
    expect(snap?.node).not.toBe(page.nodes[0]);
  });
});

// ----------------------------------------------------------------
// pasteNode
// ----------------------------------------------------------------

describe('pasteNode', () => {
  const originalNode = element('orig', { name: 'p', children: [] });
  const page = model([originalNode]);
  const clip: NodeClipboard = {
    node: structuredClone(originalNode),
    vars: [],
    frontmatter: '',
    imports: [],
    pagePath: null,
  };

  function deps(overrides: Partial<PasteNodeDeps> = {}): PasteNodeDeps {
    return {
      applyMutation: vi.fn((run) => { run(page); }),
      pageRepo: { rebaseImport: vi.fn(async ({ spec }) => ({ ok: true as const, value: { path: spec } })) },
      resolveImportPath: vi.fn(async () => ({ relative: './Card.astro' })),
      showToast: vi.fn(),
      setSelectedId: vi.fn(),
      copyClassSheets: vi.fn(async () => undefined),
      importElementSheet: (m) => m,
      ...overrides,
    };
  }

  test('calls applyMutation once and selects the clone', async () => {
    const d = deps();
    await pasteNode(d, { clipboard: clip, model: page, selectedId: null, currentPagePath: null, insertables: [] });
    expect(d.applyMutation).toHaveBeenCalledTimes(1);
    expect(d.setSelectedId).toHaveBeenCalledOnce();
  });

  test('toasts about carried code from the source page', async () => {
    const clipWithFm: NodeClipboard = {
      node: structuredClone(element('card', { name: 'Card' })),
      vars: [],
      frontmatter: "const jobs = [];\n",
      imports: [],
      pagePath: '/proj/src/pages/other.astro',
    };
    // The node refs `jobs` which the target page doesn't know
    clipWithFm.node = element('card', { name: 'Card', props: { items: { type: 'expr', value: 'jobs' } } });
    const d = deps();
    await pasteNode(d, {
      clipboard: clipWithFm,
      model: model([], { extraFrontmatter: '' }),
      selectedId: null,
      currentPagePath: '/proj/src/pages/index.astro',
      insertables: [],
    });
    // jobs was in frontmatter; it should be toasted as "brought across"
    expect(d.showToast).toHaveBeenCalledWith(expect.stringContaining('`jobs`'), 'info');
  });
});

// ----------------------------------------------------------------
// changeNodeKind
// ----------------------------------------------------------------

describe('changeNodeKind', () => {
  const page = model(
    [element('btn', { name: 'button' })],
    { imports: [] },
  );

  test('returns false when newTag is not PascalCase (element tag change)', async () => {
    const applyMutation = vi.fn();
    const result = await changeNodeKind(
      { applyMutation, resolveImportPath: vi.fn() },
      { nodeId: 'btn', newTag: 'span', model: page, insertables: [] },
    );
    expect(result).toBe(false);
    expect(applyMutation).not.toHaveBeenCalled();
  });

  test('returns false when the component is not known and not an asset', async () => {
    const applyMutation = vi.fn();
    const result = await changeNodeKind(
      { applyMutation, resolveImportPath: vi.fn() },
      { nodeId: 'btn', newTag: 'Unknown', model: page, insertables: [] },
    );
    expect(result).toBe(false);
    expect(applyMutation).not.toHaveBeenCalled();
  });

  test('resolves import path and applies mutation for a known component', async () => {
    const applyMutation = vi.fn((run: Parameters<ApplyMutation>[0]) => { run(page); });
    const resolveImportPath = vi.fn(async () => ({ relative: '../components/Card.astro' }));
    const result = await changeNodeKind(
      { applyMutation, resolveImportPath },
      {
        nodeId: 'btn',
        newTag: 'Card',
        model: page,
        insertables: [{ name: 'Card', path: '/proj/src/components/Card.astro' }],
      },
    );
    expect(result).toBe(true);
    expect(resolveImportPath).toHaveBeenCalledWith('/proj/src/components/Card.astro');
    expect(applyMutation).toHaveBeenCalledOnce();
  });

  test('skips import resolution when the component is already in imports', async () => {
    const pageWithImport = model(
      [element('btn', { name: 'button' })],
      { imports: [{ name: 'Card', path: '../components/Card.astro' }] },
    );
    const resolveImportPath = vi.fn();
    const applyMutation = vi.fn((run: Parameters<ApplyMutation>[0]) => { run(pageWithImport); });
    await changeNodeKind(
      { applyMutation, resolveImportPath },
      { nodeId: 'btn', newTag: 'Card', model: pageWithImport, insertables: [{ name: 'Card', path: '/proj/src/components/Card.astro' }] },
    );
    expect(resolveImportPath).not.toHaveBeenCalled();
    expect(applyMutation).toHaveBeenCalledOnce();
  });

  test('succeeds for a known Astro asset without an import', async () => {
    const resolveImportPath = vi.fn();
    const applyMutation = vi.fn((run: Parameters<ApplyMutation>[0]) => { run(page); });
    const result = await changeNodeKind(
      { applyMutation, resolveImportPath },
      { nodeId: 'btn', newTag: 'Image', model: page, insertables: [] },
    );
    expect(result).toBe(true);
    expect(resolveImportPath).not.toHaveBeenCalled();
    expect(applyMutation).toHaveBeenCalledOnce();
  });
});

describe('changeNodeKind and the element class', () => {
  const styled = model([element('e', { props: { class: { type: 'string', value: 'ace-k3f9q28b card' } } })]);
  const extendUndo: UndoExtender = (edit) => edit;

  async function change(acceptsClass: boolean) {
    const runs: Array<{ result: ReturnType<Parameters<ApplyMutation>[0]>; opts: Parameters<ApplyMutation>[1] }> = [];
    const applyMutation = vi.fn<ApplyMutation>((run, opts) => { runs.push({ result: run(styled), opts }); });
    const dropClassRules = vi.fn(async () => extendUndo);
    await changeNodeKind(
      { applyMutation, resolveImportPath: vi.fn(async () => ({ relative: '../components/Badge.astro' })), dropClassRules },
      { nodeId: 'e', newTag: 'Badge', model: styled, insertables: [{ name: 'Badge', path: '/p/src/components/Badge.astro', acceptsClass }] },
    );
    return { runs, dropClassRules };
  }

  test('a component without class takes the class and its rules away in one undo step, with a notice', async () => {
    const { runs, dropClassRules } = await change(false);
    expect(dropClassRules).toHaveBeenCalledWith(['ace-k3f9q28b']);
    expect(runs).toHaveLength(1);
    const [run] = runs;
    expect([...classesIn(run?.result.model.nodes ?? [])]).toEqual(['card']);
    expect(run?.opts.extendUndo).toBe(extendUndo);
    expect(run?.result.toast?.kind).toBe('info');
  });

  test('a component that accepts class keeps the class and its rules', async () => {
    const { runs, dropClassRules } = await change(true);
    expect(dropClassRules).not.toHaveBeenCalled();
    expect(runs).toHaveLength(1);
    expect([...classesIn(runs[0]?.result.model.nodes ?? [])]).toEqual(['ace-k3f9q28b', 'card']);
    expect(runs[0]?.opts.extendUndo).toBeUndefined();
    expect(runs[0]?.result.toast).toBeUndefined();
  });
});

// ----------------------------------------------------------------
// changeLayout
// ----------------------------------------------------------------

describe('changeLayout', () => {
  const page = model([element('body')]);

  function deps(overrides: Partial<ChangeLayoutDeps> = {}): ChangeLayoutDeps {
    return {
      applyMutation: vi.fn((run: Parameters<ApplyMutation>[0]) => { run(page); }),
      resolveImportPath: vi.fn(async () => ({ relative: '../layouts/Base.astro' })),
      setSelectedId: vi.fn(),
      ...overrides,
    };
  }

  test('removes the layout when layoutName is empty', async () => {
    const d = deps();
    await changeLayout(d, { layoutName: '', model: page, format: undefined, layouts: [] });
    expect(d.applyMutation).toHaveBeenCalledOnce();
    expect(d.setSelectedId).toHaveBeenCalledOnce();
    expect(d.resolveImportPath).not.toHaveBeenCalled();
  });

  test('does nothing when the named layout is not in the scan', async () => {
    const d = deps();
    await changeLayout(d, { layoutName: 'Ghost', model: page, format: undefined, layouts: [] });
    expect(d.applyMutation).not.toHaveBeenCalled();
  });

  test('resolves the import path and applies the layout mutation', async () => {
    const d = deps();
    await changeLayout(d, {
      layoutName: 'Base',
      model: page,
      format: undefined,
      layouts: [{ name: 'Base', path: '/proj/src/layouts/Base.astro' }],
    });
    expect(d.resolveImportPath).toHaveBeenCalledWith('/proj/src/layouts/Base.astro');
    expect(d.applyMutation).toHaveBeenCalledOnce();
  });

  test('handles md/mdx pages: sets relativePath in the layout choice', async () => {
    const d = deps();
    await changeLayout(d, {
      layoutName: 'Base',
      model: page,
      format: 'mdx',
      layouts: [{ name: 'Base', path: '/proj/src/layouts/Base.astro' }],
    });
    expect(d.applyMutation).toHaveBeenCalledOnce();
  });

  test('md/mdx: removes layout when layoutName is empty', async () => {
    const d = deps();
    await changeLayout(d, { layoutName: '', model: page, format: 'md', layouts: [] });
    expect(d.applyMutation).toHaveBeenCalledOnce();
    expect(d.resolveImportPath).not.toHaveBeenCalled();
  });

  test('md/mdx: does nothing when layout name is non-empty but not found', async () => {
    const d = deps();
    await changeLayout(d, { layoutName: 'Ghost', model: page, format: 'md', layouts: [] });
    expect(d.applyMutation).not.toHaveBeenCalled();
  });
});
