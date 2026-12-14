// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import { duplicateNode as duplicateNodeModel, type Node, type PageModel } from '../../engine/page/pageModel.ts';
import { classesIn, elementClassRenames } from '../../engine/page/elementClasses.ts';
import { propsOf } from '../../engine/page/node';
import { isElementClass, type ElementClass } from '../../shared/elementClass.ts';
import { isDigest, type Digest } from '../../shared/domain/paths.ts';
import {
  duplicateNode,
  pasteNode,
  type CopyClassSheets,
} from '../../electron-renderer/features/pages/use-cases/structureEdits.ts';
import { copyClassSheets, importElementSheet } from '../../electron-renderer/features/pages/use-cases/elementClassSheets.ts';
import type { StyleRepo } from '../../electron-renderer/platform/styleRepo.ts';
import type { MutationOpts, MutationResult } from '../../electron-renderer/features/pages/usePageModel.ts';
import type { UndoCommand } from '../../engine/page/history.ts';
import { page } from '../helpers/pageModel.ts';

const str = (value: string) => ({ type: 'string' as const, value });

function cls(name: string): ElementClass {
  if (!isElementClass(name)) throw new Error(`${name} is not an element class`);
  return name;
}

function first(model: PageModel): Node {
  const node = model.nodes[0];
  if (!node) throw new Error('empty page');
  return node;
}

function digest(): Digest {
  const value = '0'.repeat(64);
  if (!isDigest(value)) throw new Error('bad digest');
  return value;
}

function h1(id: string, cls: string): Node {
  return { id, kind: 'element', name: 'h1', props: { class: str(cls) }, children: [] };
}

function style(inner: string): Node {
  return { id: 'style', kind: 'raw', name: 'style', inner };
}

function classOf(node: Node | undefined): string {
  const prop = node ? propsOf(node)?.['class'] : undefined;
  return prop?.type === 'string' ? prop.value : '';
}

describe('duplicateNode with an element class', () => {
  test('the copy gets a fresh element class and keeps its other classes in place', () => {
    const model = page([h1('a', 'card ace-aaaaa1rt big')]);
    const renames = elementClassRenames([first(model)], classesIn(model.nodes));
    const next = duplicateNodeModel(model, 'a', renames).model;
    const [, copied] = classOf(next.nodes[1]).split(' ');
    expect(classOf(next.nodes[0])).toBe('card ace-aaaaa1rt big');
    expect(isElementClass(copied ?? '')).toBe(true);
    expect(copied).not.toBe('ace-aaaaa1rt');
    expect(classOf(next.nodes[1])).toBe(`card ${copied} big`);
  });

  test('a box node with no element class renames nothing and the copy gets a fresh one', () => {
    const model = page([h1('a', 'card')]);
    const renames = elementClassRenames([first(model)], classesIn(model.nodes));
    expect(renames.size).toBe(0);
    expect(classOf(duplicateNodeModel(model, 'a', renames).model.nodes[1])).toMatch(/^card ace-[a-z0-9]{8}$/);
  });

  test('a page <style> block that names the class is left alone', () => {
    const model = page([h1('a', 'ace-aaaaa1rt'), style('.ace-aaaaa1rt { color: red; }')]);
    const renames = elementClassRenames([first(model)], classesIn(model.nodes));
    const next = duplicateNodeModel(model, 'a', renames).model;
    expect(next.nodes.find((n) => n.kind === 'raw')?.inner).toBe('.ace-aaaaa1rt { color: red; }');
  });

  test('a minted class never matches a class already on the page', () => {
    const model = page([h1('a', 'ace-aaaaa1rt'), h1('b', 'ace-bbbbb2i2')]);
    const draws = [...'bbbbb2ccccc3'].map((ch) => ('abcdefghijklmnopqrstuvwxyz0123456789'.indexOf(ch) + 0.5) / 36);
    const renames = elementClassRenames([first(model)], classesIn(model.nodes), () => draws.shift() ?? 0);
    expect([...renames.values()]).toEqual(['ace-ccccc39a']);
  });
});

function harness(model: PageModel, extender?: (edit: UndoCommand) => UndoCommand) {
  const runs: { result: MutationResult; opts: MutationOpts }[] = [];
  const copySheets = vi.fn<CopyClassSheets>(async () => extender);
  const applyMutation = vi.fn((run: (m: PageModel) => MutationResult, opts: MutationOpts) => {
    runs.push({ result: run(model), opts });
  });
  const importElementSheet = vi.fn((m: PageModel) => ({ ...m, extraFrontmatter: IMPORT }));
  return { runs, copySheets, applyMutation, importElementSheet };
}

const IMPORT = "import '../styles/elements.css';";

describe('duplicate and paste use cases', () => {
  test('duplicate copies the stylesheet rules under one undo step', async () => {
    const extender = (edit: UndoCommand) => edit;
    const model = page([h1('a', 'ace-aaaaa1rt')]);
    const h = harness(model, extender);
    await duplicateNode({ applyMutation: h.applyMutation, copyClassSheets: h.copySheets, importElementSheet: h.importElementSheet }, { model, nodeId: 'a', insertables: [] });
    const renames = h.copySheets.mock.calls[0]?.[0];
    const copied = classOf(h.runs[0]?.result.model.nodes[1]);
    expect(renames?.get(cls('ace-aaaaa1rt'))).toBe(copied);
    expect(h.runs[0]?.opts.extendUndo).toBe(extender);
    expect(h.runs[0]?.result.model.extraFrontmatter).toBe(IMPORT);
    expect(h.runs[0]?.result.suggestedNextId).toBe(h.runs[0]?.result.model.nodes[1]?.id);
  });

  test('duplicate of a node with no element class touches no stylesheet', async () => {
    const model = page([h1('a', 'card')]);
    const h = harness(model);
    await duplicateNode({ applyMutation: h.applyMutation, copyClassSheets: h.copySheets, importElementSheet: h.importElementSheet }, { model, nodeId: 'a', insertables: [] });
    expect(h.copySheets).not.toHaveBeenCalled();
    expect(h.runs).toHaveLength(1);
    expect(h.runs[0]?.result.model.extraFrontmatter).not.toBe(IMPORT);
  });

  test('paste gives the pasted node a fresh element class', async () => {
    const model = page([h1('a', 'ace-aaaaa1rt')]);
    const h = harness(model);
    await pasteNode(
      {
        applyMutation: h.applyMutation,
        copyClassSheets: h.copySheets,
        importElementSheet: h.importElementSheet,
        pageRepo: { rebaseImport: vi.fn() },
        resolveImportPath: vi.fn(),
        showToast: vi.fn(),
        setSelectedId: vi.fn(),
      },
      {
        clipboard: { node: structuredClone(first(model)), vars: [], frontmatter: '', pagePath: null },
        model,
        selectedId: 'a',
        currentPagePath: null,
        insertables: [],
      },
    );
    const classes = h.runs[0]?.result.model.nodes.map(classOf) ?? [];
    expect(classes).toHaveLength(2);
    expect(isElementClass(classes[1] ?? '')).toBe(true);
    expect(classes[1]).not.toBe('ace-aaaaa1rt');
    expect(h.copySheets).toHaveBeenCalledOnce();
  });
});

const ELEMENTS = '/p/src/styles/elements.css';

function fakeRepo(files: Record<string, string>) {
  const repo: Pick<StyleRepo, 'readFile' | 'writeFile'> = {
    readFile: async (path) =>
      path in files ? { ok: true, value: { css: files[path] ?? '' } } : { ok: false, error: { code: 'style/unknown', message: 'missing' } },
    writeFile: async ({ filePath, css }) => {
      files[filePath] = css;
      return { ok: true, value: { ok: true, digest: digest() } };
    },
  };
  return repo;
}

describe('copyClassSheets', () => {
  const renames = new Map([[cls('ace-aaaaa1rt'), cls('ace-bbbbb2i2')]]);
  const page = { label: 'Duplicate h1', undo: vi.fn(), redo: vi.fn() };

  test('copies the rule in the element stylesheet only, and undo and redo swap it back and forth', async () => {
    const files = { [ELEMENTS]: '.ace-aaaaa1rt { color: red; }', '/p/src/styles/site.css': '.ace-aaaaa1rt { color: blue; }' };
    const extend = await copyClassSheets(fakeRepo(files), '/p', renames);
    expect(files[ELEMENTS]).toBe('.ace-aaaaa1rt { color: red; }\n.ace-bbbbb2i2 { color: red; }');
    expect(files['/p/src/styles/site.css']).toBe('.ace-aaaaa1rt { color: blue; }');
    const step = extend?.(page);
    await step?.undo();
    expect(page.undo).toHaveBeenCalledOnce();
    expect(files[ELEMENTS]).toBe('.ace-aaaaa1rt { color: red; }');
    await step?.redo();
    expect(files[ELEMENTS]).toBe('.ace-aaaaa1rt { color: red; }\n.ace-bbbbb2i2 { color: red; }');
  });

  test('undo leaves the sheet alone when it was edited after the copy', async () => {
    const files = { [ELEMENTS]: '.ace-aaaaa1rt { color: red; }' };
    const step = (await copyClassSheets(fakeRepo(files), '/p', renames))?.(page);
    files[ELEMENTS] = 'edited';
    await step?.undo();
    expect(files[ELEMENTS]).toBe('edited');
  });

  test('returns no extender when the element stylesheet does not name the class or does not exist', async () => {
    expect(await copyClassSheets(fakeRepo({ [ELEMENTS]: '.x {}' }), '/p', renames)).toBeUndefined();
    expect(await copyClassSheets(fakeRepo({ '/p/src/styles/site.css': '.ace-aaaaa1rt { color: red; }' }), '/p', renames)).toBeUndefined();
  });
});

describe('copy on one page and paste on another', () => {
  test('the pasted element gets a copy of every rule and page B imports the element stylesheet, in one undo step', async () => {
    const sheet = [
      '.ace-aaaaa1rt { color: red; }',
      '.ace-aaaaa1rt:hover { color: blue; }',
      '@media (min-width: 40rem) { .ace-aaaaa1rt { color: pink; } }',
    ].join('\n');
    const files: Record<string, string> = { [ELEMENTS]: sheet };
    const repo = fakeRepo(files);
    const pageA = page([h1('a', 'ace-aaaaa1rt')]);
    const pageB = page([h1('b', 'card')]);
    const runs: { result: MutationResult; opts: MutationOpts }[] = [];
    await pasteNode(
      {
        applyMutation: (run, opts) => { runs.push({ result: run(pageB), opts }); },
        copyClassSheets: (renames) => copyClassSheets(repo, '/p', renames),
        importElementSheet: importElementSheet('/p', '/p/src/pages/about/b.astro'),
        pageRepo: { rebaseImport: vi.fn() },
        resolveImportPath: vi.fn(),
        showToast: vi.fn(),
        setSelectedId: vi.fn(),
      },
      {
        clipboard: { node: structuredClone(first(pageA)), vars: [], frontmatter: '', pagePath: '/p/src/pages/a.astro' },
        model: pageB,
        selectedId: 'b',
        currentPagePath: '/p/src/pages/about/b.astro',
        insertables: [],
      },
    );
    expect(runs).toHaveLength(1);
    const pasted = classOf(runs[0]?.result.model.nodes[1]);
    expect(isElementClass(pasted)).toBe(true);
    expect(files[ELEMENTS]).toBe([
      '.ace-aaaaa1rt { color: red; }',
      `.${pasted} { color: red; }`,
      '.ace-aaaaa1rt:hover { color: blue; }',
      `.${pasted}:hover { color: blue; }`,
      `@media (min-width: 40rem) { .ace-aaaaa1rt { color: pink; } .${pasted} { color: pink; } }`,
    ].join('\n'));
    expect(runs[0]?.result.model.extraFrontmatter).toBe("import '../../styles/elements.css';\n");
    await runs[0]?.opts.extendUndo?.({ label: 'Paste', undo: async () => {}, redo: async () => {} }).undo();
    expect(files[ELEMENTS]).toBe(sheet);
  });
});
