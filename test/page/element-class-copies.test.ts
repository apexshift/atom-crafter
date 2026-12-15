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
import { copyClassSheets } from '../../electron-renderer/features/pages/use-cases/elementClassSheets.ts';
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
    const model = page([h1('a', 'card ace-8oo2erj1 big')]);
    const renames = elementClassRenames(first(model), classesIn(model.nodes));
    const next = duplicateNodeModel(model, 'a', renames).model;
    const copied = classOf(next.nodes[1]).split(' ')[1] ?? '';
    expect(classOf(next.nodes[0])).toBe('card ace-8oo2erj1 big');
    expect(isElementClass(copied)).toBe(true);
    expect(copied).not.toBe('ace-8oo2erj1');
    expect(classOf(next.nodes[1])).toBe(`card ${copied} big`);
  });

  test('a node with no element class is copied unchanged', () => {
    const model = page([h1('a', 'card')]);
    const renames = elementClassRenames(first(model), classesIn(model.nodes));
    expect(renames.size).toBe(0);
    expect(classOf(duplicateNodeModel(model, 'a', renames).model.nodes[1])).toBe('card');
  });

  test('an old atom- name copied alone is unchanged', () => {
    const model = page([h1('a', 'atom-aaaaaa')]);
    const renames = elementClassRenames(first(model), classesIn(model.nodes));
    expect(renames.size).toBe(0);
    expect(classOf(duplicateNodeModel(model, 'a', renames).model.nodes[1])).toBe('atom-aaaaaa');
  });

  test('rules in the page <style> block are copied to the new class', () => {
    const model = page([h1('a', 'ace-8oo2erj1'), style('.ace-8oo2erj1 { color: red; }')]);
    const renames = elementClassRenames(first(model), classesIn(model.nodes));
    const next = duplicateNodeModel(model, 'a', renames).model;
    const copied = classOf(next.nodes[1]);
    const inner = next.nodes.find((n) => n.kind === 'raw')?.inner;
    expect(inner).toBe(`.ace-8oo2erj1 { color: red; }\n.${copied} { color: red; }`);
  });

  test('a minted class never matches a class already on the page', () => {
    const model = page([h1('a', 'ace-8oo2erj1'), h1('b', 'ace-bbbbbb1i')]);
    const draws = [...'bbbbbbk3m7pq'].map((ch) => ('abcdefghijklmnopqrstuvwxyz0123456789'.indexOf(ch) + 0.5) / 36);
    const renames = elementClassRenames(first(model), classesIn(model.nodes), () => draws.shift() ?? 0);
    expect([...renames.values()]).toEqual(['ace-k3m7pqvo']);
  });
});

function harness(model: PageModel, extender?: (edit: UndoCommand) => UndoCommand) {
  const runs: { result: MutationResult; opts: MutationOpts }[] = [];
  const copySheets = vi.fn<CopyClassSheets>(async () => extender);
  const applyMutation = vi.fn((run: (m: PageModel) => MutationResult, opts: MutationOpts) => {
    runs.push({ result: run(model), opts });
  });
  return { runs, copySheets, applyMutation };
}

describe('duplicate and paste use cases', () => {
  test('duplicate copies the stylesheet rules under one undo step', async () => {
    const extender = (edit: UndoCommand) => edit;
    const model = page([h1('a', 'ace-8oo2erj1')]);
    const h = harness(model, extender);
    await duplicateNode({ applyMutation: h.applyMutation, copyClassSheets: h.copySheets }, { model, nodeId: 'a' });
    const renames = h.copySheets.mock.calls[0]?.[0];
    const copied = classOf(h.runs[0]?.result.model.nodes[1]);
    expect(renames?.get(cls('ace-8oo2erj1'))).toBe(copied);
    expect(h.runs[0]?.opts.extendUndo).toBe(extender);
    expect(h.runs[0]?.result.suggestedNextId).toBe(h.runs[0]?.result.model.nodes[1]?.id);
  });

  test('duplicate of a node with no element class touches no stylesheet', async () => {
    const model = page([h1('a', 'card')]);
    const h = harness(model);
    await duplicateNode({ applyMutation: h.applyMutation, copyClassSheets: h.copySheets }, { model, nodeId: 'a' });
    expect(h.copySheets).not.toHaveBeenCalled();
    expect(h.runs).toHaveLength(1);
  });

  test('paste gives the pasted node a fresh element class', async () => {
    const model = page([h1('a', 'ace-8oo2erj1')]);
    const h = harness(model);
    await pasteNode(
      {
        applyMutation: h.applyMutation,
        copyClassSheets: h.copySheets,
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
    const pasted = classes[1] ?? '';
    expect(classes).toHaveLength(2);
    expect(isElementClass(pasted)).toBe(true);
    expect(pasted).not.toBe('ace-8oo2erj1');
    expect(h.copySheets).toHaveBeenCalledOnce();
  });
});

function fakeRepo(files: Record<string, string>) {
  const repo: Pick<StyleRepo, 'listFiles' | 'readFile' | 'writeFile'> = {
    listFiles: async () => ({ ok: true, value: { files: Object.keys(files).map((path) => ({ path })) } }),
    readFile: async (path) => ({ ok: true, value: { css: files[path] ?? '' } }),
    writeFile: async ({ filePath, css }) => {
      files[filePath] = css;
      return { ok: true, value: { ok: true, digest: digest() } };
    },
  };
  return repo;
}

describe('copyClassSheets', () => {
  const renames = new Map([[cls('ace-8oo2erj1'), cls('ace-bbbbbb1i')]]);
  const page = { label: 'Duplicate h1', undo: vi.fn(), redo: vi.fn() };

  test('writes the copied rule and undo and redo swap the sheet back and forth', async () => {
    const files = { '/p/site.css': '.ace-8oo2erj1 { color: red; }', '/p/other.css': '.x { color: blue; }' };
    const extend = await copyClassSheets(fakeRepo(files), '/p', renames);
    expect(files['/p/site.css']).toBe('.ace-8oo2erj1 { color: red; }\n.ace-bbbbbb1i { color: red; }');
    expect(files['/p/other.css']).toBe('.x { color: blue; }');
    const step = extend?.(page);
    await step?.undo();
    expect(page.undo).toHaveBeenCalledOnce();
    expect(files['/p/site.css']).toBe('.ace-8oo2erj1 { color: red; }');
    await step?.redo();
    expect(files['/p/site.css']).toBe('.ace-8oo2erj1 { color: red; }\n.ace-bbbbbb1i { color: red; }');
  });

  test('undo leaves a sheet alone that was edited after the copy', async () => {
    const files = { '/p/site.css': '.ace-8oo2erj1 { color: red; }' };
    const step = (await copyClassSheets(fakeRepo(files), '/p', renames))?.(page);
    files['/p/site.css'] = 'edited';
    await step?.undo();
    expect(files['/p/site.css']).toBe('edited');
  });

  test('returns no extender when no sheet names the class', async () => {
    expect(await copyClassSheets(fakeRepo({ '/p/site.css': '.x {}' }), '/p', renames)).toBeUndefined();
  });
});
