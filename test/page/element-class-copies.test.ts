// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import { duplicateNode as duplicateNodeModel, type Node, type PageModel } from '../../engine/page/pageModel.ts';
import { classesIn, elementClassRenames } from '../../engine/page/elementClasses.ts';
import { propsOf } from '../../engine/page/node';
import { isElementClass } from '../../shared/elementClass.ts';
import { isDigest, type Digest } from '../../shared/domain/paths.ts';
import {
  duplicateNode,
  pasteNode,
} from '../../electron-renderer/features/pages/use-cases/structureEdits.ts';
import { commitSheetEdits, type SheetText } from '../../electron-renderer/features/pages/use-cases/elementClassSheets.ts';
import { isOwnStyleWrite, rememberStyleDoc } from '../../electron-renderer/platform/styleDocSync.ts';
import type { StyleRepo } from '../../electron-renderer/platform/styleRepo.ts';
import type { MutationOpts, MutationResult } from '../../electron-renderer/features/pages/usePageModel.ts';
import type { UndoCommand } from '../../engine/page/history.ts';
import { page } from '../helpers/pageModel.ts';

const str = (value: string) => ({ type: 'string' as const, value });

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
  const sheets: SheetText[] = [{ path: 'src/styles/elements.css', css: '.ace-8oo2erj1 { color: red; }' }];
  const commit = vi.fn(async (_before: readonly SheetText[], _after: readonly SheetText[]) => extender);
  const applyMutation = vi.fn((run: (m: PageModel) => MutationResult, opts: MutationOpts) => {
    runs.push({ result: run(model), opts });
  });
  return {
    runs,
    applyMutation,
    readElementSheets: async () => sheets,
    commitSheetEdits: commit,
    sheets,
  };
}

describe('duplicate and paste use cases', () => {
  test('duplicate copies the element stylesheet rules under one undo step', async () => {
    const extender = (edit: UndoCommand) => edit;
    const model = page([h1('a', 'ace-8oo2erj1')]);
    const h = harness(model, extender);
    await duplicateNode(
      { applyMutation: h.applyMutation, readElementSheets: h.readElementSheets, commitSheetEdits: h.commitSheetEdits },
      { model, nodeId: 'a' },
    );
    const copied = classOf(h.runs[0]?.result.model.nodes[1]);
    const written = h.commitSheetEdits.mock.calls[0]?.[1]?.[0]?.css ?? '';
    expect(classOf(h.runs[0]?.result.model.nodes[0])).toBe('ace-8oo2erj1');
    expect(isElementClass(copied)).toBe(true);
    expect(copied).not.toBe('ace-8oo2erj1');
    expect(written).toContain('.ace-8oo2erj1 { color: red; }');
    expect(written).toContain(`.${copied} { color: red; }`);
    expect(h.runs[0]?.opts.extendUndo).toBe(extender);
    expect(h.runs[0]?.result.suggestedNextId).toBe(h.runs[0]?.result.model.nodes[1]?.id);
  });

  test('duplicate of a node with no element class mints one and leaves the sheet', async () => {
    const model = page([h1('a', 'card')]);
    const h = harness(model);
    await duplicateNode(
      { applyMutation: h.applyMutation, readElementSheets: h.readElementSheets, commitSheetEdits: h.commitSheetEdits },
      { model, nodeId: 'a' },
    );
    const copied = classOf(h.runs[0]?.result.model.nodes[1]).split(' ');
    expect(copied[0]).toBe('card');
    expect(isElementClass(copied[1] ?? '')).toBe(true);
    expect(h.commitSheetEdits.mock.calls[0]?.[1]?.[0]?.css).toBe(h.sheets[0]?.css);
    expect(h.runs).toHaveLength(1);
  });

  test('paste gives the pasted node a fresh element class', async () => {
    const model = page([h1('a', 'ace-8oo2erj1')]);
    const h = harness(model);
    await pasteNode(
      {
        applyMutation: h.applyMutation,
        readElementSheets: h.readElementSheets,
        commitSheetEdits: h.commitSheetEdits,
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
    expect(h.commitSheetEdits).toHaveBeenCalledOnce();
    expect(h.commitSheetEdits.mock.calls[0]?.[1]?.[0]?.css).toContain(`.${pasted}`);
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

describe('commitSheetEdits', () => {
  const before = [{ path: '/p/src/styles/elements.css', css: '.ace-8oo2erj1 { color: red; }' }];
  const after = [{ path: '/p/src/styles/elements.css', css: '.ace-8oo2erj1 { color: red; }\n.ace-bbbbbb1i { color: red; }' }];
  const step = { label: 'Duplicate h1', undo: vi.fn(), redo: vi.fn() };

  test('writes the copied rule and undo and redo swap the sheet back and forth', async () => {
    const files: Record<string, string> = { '/p/src/styles/elements.css': before[0]?.css ?? '' };
    const extend = await commitSheetEdits(fakeRepo(files), before, after);
    expect(files['/p/src/styles/elements.css']).toBe(after[0]?.css);
    const wrapped = extend?.(step);
    await wrapped?.undo();
    expect(step.undo).toHaveBeenCalledOnce();
    expect(files['/p/src/styles/elements.css']).toBe(before[0]?.css);
    await wrapped?.redo();
    expect(files['/p/src/styles/elements.css']).toBe(after[0]?.css);
  });

  test('undo leaves a sheet alone that was edited after the copy', async () => {
    const files: Record<string, string> = { '/p/src/styles/elements.css': before[0]?.css ?? '' };
    const wrapped = (await commitSheetEdits(fakeRepo(files), before, after))?.(step);
    files['/p/src/styles/elements.css'] = 'edited';
    await wrapped?.undo();
    expect(files['/p/src/styles/elements.css']).toBe('edited');
  });

  test('returns no extender when the element stylesheet is unchanged', async () => {
    const files = { '/p/src/styles/elements.css': before[0]?.css ?? '' };
    expect(await commitSheetEdits(fakeRepo(files), before, before)).toBeUndefined();
  });

  test('a sheet write behind an open style doc updates that doc so the next save is not a conflict', async () => {
    const path = '/p/src/styles/elements.css';
    let disk = before[0]?.css ?? '';
    let n = 0;
    const nextDigest = (): Digest => {
      n += 1;
      const value = n.toString(16).padStart(64, '0');
      if (!isDigest(value)) throw new Error('bad digest');
      return value;
    };
    let diskDigest = nextDigest();
    const open = { css: disk, digest: diskDigest };
    rememberStyleDoc(path, (css, next) => {
      open.css = css;
      if (typeof next === 'string' && isDigest(next)) open.digest = next;
    });
    const repo: Pick<StyleRepo, 'listFiles' | 'readFile' | 'writeFile'> = {
      listFiles: async () => ({ ok: true, value: { files: [{ path }] } }),
      readFile: async () => ({ ok: true, value: { css: disk, digest: diskDigest } }),
      writeFile: async ({ css, baseDigest }) => {
        if (baseDigest !== null && baseDigest !== diskDigest) {
          return {
            ok: true,
            value: {
              ok: false,
              code: 'conflict',
              message: 'This file changed on disk',
              diskDigest,
              diskText: disk,
              localText: css,
            },
          };
        }
        disk = css;
        diskDigest = nextDigest();
        return { ok: true, value: { ok: true, digest: diskDigest } };
      },
    };
    await commitSheetEdits(repo, before, after);
    expect(open.css).toBe(after[0]?.css);
    expect(open.digest).toBe(diskDigest);
    expect(isOwnStyleWrite(path, after[0]?.css ?? '', diskDigest)).toBe(true);
    expect(isOwnStyleWrite(path, before[0]?.css ?? '')).toBe(false);
    const second = await repo.writeFile({ filePath: path, css: open.css, baseDigest: open.digest });
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.value.ok).toBe(true);
  });
});
