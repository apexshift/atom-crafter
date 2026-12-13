// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, test, vi } from 'vitest';
import { usePageModel, type PersistPage, type PersistSource } from '../../electron-renderer/features/pages/usePageModel';
import { renameClass } from '../../electron-renderer/features/pages/use-cases/renameClass.ts';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore';
import { fileKind, renameClassInFile } from '../../engine/class/classUses.ts';
import { renameClassInPage } from '../../engine/page/elementClasses.ts';
import type { Node, PageModel } from '../../engine/page/pageModel';
import { page } from '../helpers/pageModel.ts';

const str = (value: string) => ({ type: 'string' as const, value });
const expr = (value: string) => ({ type: 'expr' as const, value });

const ORIGINAL = page([
  { id: 'h', kind: 'element', name: 'h1', props: { class: str('card big') }, children: [] },
  { id: 'p', kind: 'element', name: 'p', props: { class: expr('"card"') }, children: [] },
  { id: 'l', kind: 'element', name: 'p', props: { 'class:list': expr('["card"]') }, children: [] },
  { id: 's', kind: 'raw', name: 'style', inner: '.card { a: 1; }\n.card-body { a: 2; }' },
]);

const DISK = {
  'src/styles/site.css': '.card:hover { color: red; }\n',
  'src/components/Card.astro': '<div class="card"></div>\n',
};

function mountPageModel() {
  const persistPage = vi.fn<PersistPage>(async () => ({ ok: true, source: '', digest: 'a'.repeat(64) }));
  const persistSource = vi.fn<PersistSource>(async () => ({ ok: true, digest: 'a'.repeat(64) }));
  let current: ReturnType<typeof usePageModel> | undefined;
  function Harness() {
    current = usePageModel({ insertables: [], showToast: vi.fn(), persistPage, persistSource, setSelectedId: useSelectionStore.getState().setSelectedId });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => root.render(React.createElement(Harness)));
  const hook = () => {
    if (!current) throw new Error('not rendered');
    return current;
  };
  act(() => hook().setPageState({ editable: true, path: 'src/pages/index.astro', model: ORIGINAL }));
  return { hook, unmount: () => act(() => root.unmount()) };
}

function fakeDisk() {
  const files = new Map<string, string>(Object.entries(DISK));
  const renameOnDisk = vi.fn(async (from: string, to: string) => {
    for (const [file, text] of files) {
      const kind = fileKind(file);
      if (kind) files.set(file, renameClassInFile(text, kind, from, to).text);
    }
    return true;
  });
  return { files, renameOnDisk };
}

function classOf(model: PageModel | null | undefined, id: string): unknown {
  const node: Node | undefined = model?.nodes.find((n) => n.id === id);
  return node && 'props' in node ? node.props?.['class'] ?? node.props?.['class:list'] : undefined;
}

describe('renameClassInPage', () => {
  test('renames static classes and <style> selectors and leaves class:list', () => {
    const next = renameClassInPage(ORIGINAL, 'card', 'tile');
    expect(classOf(next, 'h')).toEqual(str('tile big'));
    expect(classOf(next, 'p')).toEqual(expr('"tile"'));
    expect(classOf(next, 'l')).toEqual(expr('["card"]'));
    expect(next.nodes.find((n) => n.id === 's')).toMatchObject({ inner: '.tile { a: 1; }\n.card-body { a: 2; }' });
  });

  test('returns the same model when the class is absent', () => {
    expect(renameClassInPage(ORIGINAL, 'absent', 'tile')).toBe(ORIGINAL);
  });
});

describe('renameClass use case', () => {
  test('one undo reverts the page and every stylesheet and markup file', async () => {
    const { hook, unmount } = mountPageModel();
    const disk = fakeDisk();
    const refresh = vi.fn(async () => {});
    await act(async () => {
      await renameClass({ applyMutation: hook().applyMutation, renameOnDisk: disk.renameOnDisk, refresh }, { from: 'card', to: 'tile' });
    });
    expect(classOf(hook().pageState?.model, 'h')).toEqual(str('tile big'));
    expect(Object.fromEntries(disk.files)).toEqual({
      'src/styles/site.css': '.tile:hover { color: red; }\n',
      'src/components/Card.astro': '<div class="tile"></div>\n',
    });
    expect(hook().historySteps.past).toEqual(['Rename .card to .tile']);

    await act(async () => {
      await hook().undo();
    });
    expect(hook().pageState?.model).toBe(ORIGINAL);
    expect(Object.fromEntries(disk.files)).toEqual(DISK);
    expect(hook().canUndo()).toBe(false);

    await act(async () => {
      await hook().redo();
    });
    expect(classOf(hook().pageState?.model, 'h')).toEqual(str('tile big'));
    expect(disk.files.get('src/styles/site.css')).toBe('.tile:hover { color: red; }\n');
    expect(refresh).toHaveBeenCalledTimes(3);
    unmount();
  });

  test('a refused disk rename changes nothing and records no step', async () => {
    const { hook, unmount } = mountPageModel();
    let done = true;
    await act(async () => {
      done = await renameClass(
        { applyMutation: hook().applyMutation, renameOnDisk: async () => false, refresh: async () => {} },
        { from: 'card', to: 'tile' },
      );
    });
    expect(done).toBe(false);
    expect(hook().pageState?.model).toBe(ORIGINAL);
    expect(hook().canUndo()).toBe(false);
    unmount();
  });
});
