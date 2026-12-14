// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import type { Node, PageModel } from '../../engine/page/pageModel.ts';
import { childrenOf, propsOf } from '../../engine/page/node';
import { isElementClass } from '../../shared/elementClass.ts';
import { isDigest, type Digest } from '../../shared/domain/paths.ts';
import { duplicateNode, pasteNode } from '../../electron-renderer/features/pages/use-cases/structureEdits.ts';
import { unlinkComponentInstance } from '../../electron-renderer/features/pages/use-cases/unlinkComponent.ts';
import { copyClassSheets, importElementSheet } from '../../electron-renderer/features/pages/use-cases/elementClassSheets.ts';
import type { StyleRepo } from '../../electron-renderer/platform/styleRepo.ts';
import type { MutationOpts, MutationResult } from '../../electron-renderer/features/pages/usePageModel.ts';
import { page } from '../helpers/pageModel.ts';

const ELEMENTS = '/p/src/styles/elements.css';
const HOST = '/p/src/pages/index.astro';
const str = (value: string) => ({ type: 'string' as const, value });

function el(id: string, name: string, cls: string | null, children: Node[] = []): Node {
  return { id, kind: 'element', name, props: cls === null ? {} : { class: str(cls) }, children };
}

function comp(id: string, name: string, children: Node[] = []): Node {
  return { id, kind: 'component', name, props: {}, children };
}

function classOf(node: Node | undefined): string {
  const prop = node ? propsOf(node)?.['class'] : undefined;
  return prop?.type === 'string' ? prop.value : '';
}

function kids(node: Node | undefined): Node[] {
  return (node && childrenOf(node)) || [];
}

function digest(): Digest {
  const value = '0'.repeat(64);
  if (!isDigest(value)) throw new Error('bad digest');
  return value;
}

function sheet(css: string) {
  const files: Record<string, string> = { [ELEMENTS]: css };
  const repo: Pick<StyleRepo, 'readFile' | 'writeFile'> = {
    readFile: async (path) =>
      path in files ? { ok: true, value: { css: files[path] ?? '' } } : { ok: false, error: { code: 'style/unknown', message: 'missing' } },
    writeFile: async ({ filePath, css: next }) => {
      files[filePath] = next;
      return { ok: true, value: { ok: true, digest: digest() } };
    },
  };
  return { files, copy: (renames: Parameters<typeof copyClassSheets>[2]) => copyClassSheets(repo, '/p', renames) };
}

function mutations(model: PageModel) {
  const runs: { result: MutationResult; opts: MutationOpts | undefined }[] = [];
  const applyMutation = (run: (m: PageModel) => MutationResult, opts?: MutationOpts) => {
    runs.push({ result: run(model), opts });
  };
  return { runs, applyMutation };
}

const noop = { label: 'x', undo: async () => {}, redo: async () => {} };

describe('duplicate re-mints a nested subtree', () => {
  const css = [
    '.ace-aaaaa1rt { color: red; &:hover { color: blue; } }',
    '.ace-aaaaa1rt:focus-visible { outline: 0; }',
    '@media (min-width: 40rem) { .ace-bbbbb2i2 { font-size: 2rem; } }',
  ].join('\n');
  const model = page([el('card', 'section', 'card ace-aaaaa1rt', [el('h', 'h1', 'ace-bbbbb2i2'), el('p', 'p', null), comp('x', 'Plain')])]);

  async function duplicate() {
    const s = sheet(css);
    const m = mutations(model);
    await duplicateNode(
      { applyMutation: m.applyMutation, copyClassSheets: s.copy, importElementSheet: importElementSheet('/p', HOST) },
      { model, nodeId: 'card', insertables: [{ name: 'Plain' }] },
    );
    const copy = m.runs[0]?.result.model.nodes[1];
    return { ...s, ...m, copy };
  }

  test('every element class in the copy is fresh, and shared classes stay', async () => {
    const { copy } = await duplicate();
    const [shared, own] = classOf(copy).split(' ');
    const heading = classOf(kids(copy)[0]);
    expect(shared).toBe('card');
    expect(isElementClass(own ?? '')).toBe(true);
    expect(isElementClass(heading)).toBe(true);
    expect(new Set([own, heading, 'ace-aaaaa1rt', 'ace-bbbbb2i2']).size).toBe(4);
  });

  test('the copy gets base, state, nested and breakpoint rules of its own', async () => {
    const { copy, files } = await duplicate();
    const own = classOf(copy).split(' ')[1];
    const heading = classOf(kids(copy)[0]);
    expect(files[ELEMENTS]).toContain(`.${own} { color: red; &:hover { color: blue; } }`);
    expect(files[ELEMENTS]).toContain(`.${own}:focus-visible { outline: 0; }`);
    expect(files[ELEMENTS]).toContain(`.ace-bbbbb2i2 { font-size: 2rem; } .${heading} { font-size: 2rem; }`);
    expect(files[ELEMENTS]).toContain('.ace-aaaaa1rt { color: red; &:hover { color: blue; } }');
  });

  test('a classless box element in the copy gets a class, a component that takes none does not', async () => {
    const { copy } = await duplicate();
    expect(isElementClass(classOf(kids(copy)[1]))).toBe(true);
    expect(classOf(kids(copy)[2])).toBe('');
    expect(classOf(kids(model.nodes[0])[1])).toBe('');
  });

  test('duplicate is one undo step that takes the copied rules back out', async () => {
    const { runs, files } = await duplicate();
    expect(runs).toHaveLength(1);
    await runs[0]?.opts?.extendUndo?.(noop).undo();
    expect(files[ELEMENTS]).toBe(css);
  });
});

describe('paste mints for a classless box element', () => {
  test('a pasted div with no class gets one, a component that accepts class gets one', async () => {
    const model = page([el('a', 'div', null)]);
    const m = mutations(model);
    await pasteNode(
      {
        applyMutation: m.applyMutation,
        copyClassSheets: vi.fn(),
        importElementSheet: (x) => x,
        pageRepo: { rebaseImport: vi.fn() },
        resolveImportPath: vi.fn(),
        showToast: vi.fn(),
        setSelectedId: vi.fn(),
      },
      {
        clipboard: { node: el('a', 'div', null, [comp('c', 'Card')]), vars: [], frontmatter: '', pagePath: null },
        model,
        selectedId: null,
        currentPagePath: null,
        insertables: [{ name: 'Card', acceptsClass: true }],
      },
    );
    const pasted = m.runs[0]?.result.model.nodes[1];
    expect(isElementClass(classOf(pasted))).toBe(true);
    expect(isElementClass(classOf(kids(pasted)[0]))).toBe(true);
    expect(classOf(model.nodes[0])).toBe('');
  });
});

describe('unlink re-mints and copies', () => {
  const css = '.ace-aaaaa1rt { color: red; }\n.ace-aaaaa1rt:hover { color: blue; }';
  const component = page([el('root', 'div', 'ace-aaaaa1rt', [el('t', 'p', null), el('s', 'slot', null)])]);
  const model = page([comp('card', 'Card', [el('kid', 'b', null)])], { imports: [{ name: 'Card', path: '../components/Card.astro' }] });

  async function unlink() {
    const s = sheet(css);
    const m = mutations(model);
    await unlinkComponentInstance(
      {
        applyMutation: m.applyMutation,
        pageRepo: {
          read: async () => ({ ok: true, value: { editable: true, model: component, source: '' } }),
          rebaseImport: async ({ spec }) => ({ ok: true, value: { path: spec } }),
        },
        resolveImport: async () => ({ ok: true, value: { path: '/p/src/components/Card.astro' } }),
        showToast: vi.fn(),
        setSelectedId: vi.fn(),
        confirm: async () => true,
        copyClassSheets: s.copy,
        importElementSheet: importElementSheet('/p', HOST),
      },
      {
        nodeId: 'card',
        editable: true,
        model,
        hostPath: HOST,
        projectPath: '/p',
        scanComponents: [{ name: 'Card', path: '/p/src/components/Card.astro' }],
        scanLayouts: [],
        insertables: [],
      },
    );
    return { ...s, ...m, root: m.runs[0]?.result.model.nodes[0] };
  }

  test('the unlinked markup gets a fresh element class with a copy of every rule', async () => {
    const { root, files } = await unlink();
    const own = classOf(root);
    expect(isElementClass(own)).toBe(true);
    expect(own).not.toBe('ace-aaaaa1rt');
    expect(files[ELEMENTS]).toBe(`.ace-aaaaa1rt { color: red; }\n.${own} { color: red; }\n.ace-aaaaa1rt:hover { color: blue; }\n.${own}:hover { color: blue; }`);
  });

  test("a classless box element from the component gets a class, and the instance's own children keep theirs", async () => {
    const { root } = await unlink();
    expect(isElementClass(classOf(kids(root)[0]))).toBe(true);
    expect(kids(root)[1]?.id).toBe('kid');
    expect(classOf(kids(root)[1])).toBe('');
  });

  test('unlink is one undo step that imports the element sheet and leaves the component alone', async () => {
    const { runs, files, root } = await unlink();
    expect(runs).toHaveLength(1);
    expect(runs[0]?.result.model.extraFrontmatter).toBe("import '../styles/elements.css';\n");
    expect(classOf(component.nodes[0])).toBe('ace-aaaaa1rt');
    expect(classOf(root)).not.toBe('ace-aaaaa1rt');
    await runs[0]?.opts?.extendUndo?.(noop).undo();
    expect(files[ELEMENTS]).toBe(css);
  });
});
