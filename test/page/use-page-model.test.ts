// @vitest-environment jsdom
// usePageModel: state, history, and save scheduling. Tests go through
// renderHook and only assert what the hook exposes.

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { usePageModel, type PersistPage, type PersistSource } from '../../electron-renderer/features/pages/usePageModel';
import { anchorId, useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore';
import type { PageModel, Node, PropValue, Insertable } from '../../engine/page/pageModel';
import { propsOf, type Props } from '../../engine/page/node';
import { page } from '../helpers/pageModel.ts';
import { commitElementSheet, pasteNode } from '../../electron-renderer/features/pages/use-cases/structureEdits.ts';
import { importElementSheet } from '../../electron-renderer/features/pages/use-cases/elementClassSheets.ts';
import { classesIn } from '../../engine/page/elementClasses.ts';
import type { UndoExtender } from '../../engine/page/history.ts';
import { isElementClass } from '../../shared/elementClass.ts';
import { asPreview } from '../../engine/page/previewEdit.ts';
import { parsePage } from '../../engine/astro/parsePage.ts';
import type { ConfirmDialogResult } from '../../electron-renderer/primitives/ui/ConfirmDialog.tsx';
import { isDigest } from '../../shared/domain/paths.ts';

const dialog = vi.hoisted(() => ({ answer: (): Promise<ConfirmDialogResult> => Promise.resolve(false) }));
vi.mock('../../electron-renderer/primitives/ui/ConfirmDialog.tsx', () => ({ confirmDialog: () => dialog.answer() }));

const str = (value: string): PropValue => ({ type: 'string', value });

function element(
  id: string,
  name: string,
  props: Props = {},
  children: Node[] | null = []
): Node {
  return { id, kind: 'element', name, props, children };
}

const PAGE_PATH = 'src/pages/index.astro';

function editable(model: PageModel) {
  return { editable: true as const, path: PAGE_PATH, model };
}

function renderHook<T>(hook: () => T) {
  let captured: T | undefined;
  function Harness() {
    captured = hook();
    return null;
  }
  const container = document.createElement('div');
  const root: Root = createRoot(container);
  act(() => {
    root.render(React.createElement(Harness));
  });
  // Filled synchronously inside act before any assertion runs.
  const result = {
    get current(): T {
      if (captured === undefined) throw new Error('renderHook: not yet rendered');
      return captured;
    },
  };
  return {
    result,
    unmount() {
      act(() => {
        root.unmount();
      });
    },
  };
}

function mount(insertables: Insertable[] = [], reloadFromDisk?: () => Promise<void>) {
  const savedDigest = 'a'.repeat(64);
  const persistPage = vi.fn<PersistPage>(async () => ({ ok: true, source: '', digest: savedDigest }));
  const persistSource = vi.fn<PersistSource>(async () => ({ ok: true, digest: savedDigest }));
  const showToast = vi.fn();
  useSelectionStore.setState({ selectedIds: [] });
  const view = renderHook(() =>
    usePageModel({
      insertables,
      showToast,
      persistPage,
      persistSource,
      ...(reloadFromDisk ? { reloadFromDisk } : {}),
      setSelectedId: useSelectionStore.getState().setSelectedId,
    })
  );
  return { ...view, persistPage, persistSource, showToast };
}

describe('usePageModel — setProp', () => {
  test('writes a prop onto the named node', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1', { class: str('title') })])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({
      class: str('title'),
      id: str('hero'),
    });
    unmount();
  });
});

describe('usePageModel — undo', () => {
  test('restores the model from before the mutation', async () => {
    const { result, unmount } = mount();
    const original = page([element('h', 'h1', { class: str('title') })]);
    act(() => {
      result.current.setPageState(editable(original));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    await act(async () => {
      await result.current.undo();
    });
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ class: str('title') });
    unmount();
  });

  test('restores the prior model root by reference (no deep clone)', async () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    const afterFirst = result.current.pageState?.model;
    act(() => {
      result.current.setProp('h', 'class', str('title'));
    });
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.pageState?.model).toBe(afterFirst);
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ id: str('hero') });
    unmount();
  });
});

describe('usePageModel — persistPage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('calls persistPage with the path and mutated model after the typing debounce', async () => {
    const { result, persistPage, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    expect(persistPage).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(persistPage).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(persistPage).toHaveBeenCalledTimes(1);
    expect(persistPage).toHaveBeenCalledWith(
      PAGE_PATH,
      expect.objectContaining({
        nodes: [expect.objectContaining({ id: 'h', props: { id: str('hero') } })],
      }),
      null,
    );
    unmount();
  });

  test('flushes persistPage immediately on undo', async () => {
    const { result, persistPage, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    persistPage.mockClear();
    await act(async () => {
      await result.current.undo();
    });
    expect(persistPage).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(persistPage).toHaveBeenCalledTimes(1);
    const undone = persistPage.mock.calls[0][1];
    expect(propsOf(undone.nodes[0])).toEqual({});
    unmount();
  });
});

describe('usePageModel — redo', () => {
  test('replays the undone mutation', async () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    await act(async () => {
      await result.current.undo();
    });
    await act(async () => {
      await result.current.redo();
    });
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ id: str('hero') });
    unmount();
  });

  test('restores the future model root by reference (no deep clone)', async () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    const afterEdit = result.current.pageState?.model;
    await act(async () => {
      await result.current.undo();
    });
    await act(async () => {
      await result.current.redo();
    });
    expect(result.current.pageState?.model).toBe(afterEdit);
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ id: str('hero') });
    unmount();
  });
});

describe('usePageModel — historyTick', () => {
  test('increments on every undo and redo', async () => {
    const { result, unmount } = mount();
    expect(result.current.historyTick).toBe(0);
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.historyTick).toBe(1);
    await act(async () => {
      await result.current.redo();
    });
    expect(result.current.historyTick).toBe(2);
    unmount();
  });

  // Code-dock CSS writes mutate raw <style> outside the styles panel's PostCSS
  // cache; bumping historyTick is the same force-rescan signal undo/redo use
  // (#102 / research #94).
  test('bumpHistoryTick increments without undoing', () => {
    const { result, unmount } = mount();
    expect(result.current.historyTick).toBe(0);
    act(() => {
      result.current.bumpHistoryTick();
    });
    expect(result.current.historyTick).toBe(1);
    act(() => {
      result.current.bumpHistoryTick();
    });
    expect(result.current.historyTick).toBe(2);
    unmount();
  });
});

describe('usePageModel — toast', () => {
  test('surfaces a moveNode toast through showToast', () => {
    const { result, showToast, unmount } = mount();
    const item: Node = {
      id: 'item',
      kind: 'element',
      name: 'li',
      props: { href: { type: 'expr', value: 'service.url' } },
      children: [{ id: 't', kind: 'expr', value: 'service.text' }],
    };
    const loop: Node = {
      id: 'loop',
      kind: 'map',
      head: 'services.map((service) => (',
      children: [item],
    };
    act(() => {
      result.current.setPageState(editable(page([loop, element('out', 'div')])));
    });
    act(() => {
      result.current.moveNode('item', { parentId: 'out', index: 0 });
    });
    expect(showToast).toHaveBeenCalledWith('Removed 2 bindings that referenced service.', 'info');
    unmount();
  });
});

describe('usePageModel — selection', () => {
  test('applies suggestedNextId from removeNode when the deleted node was selected', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(
        editable(page([element('a', 'div'), element('b', 'div'), element('c', 'div')]))
      );
      useSelectionStore.getState().setSelectedId('b');
    });
    act(() => {
      result.current.removeNode('b');
    });
    expect(result.current.pageState?.model?.nodes.map((n: Node) => n.id)).toEqual(['a', 'c']);
    expect(anchorId(useSelectionStore.getState().selectedIds)).toBe('c');
    unmount();
  });
});

describe('usePageModel — coalesce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('same coalesceKey within 800 ms collapses into one undo step', async () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('a'));
    });
    act(() => {
      vi.advanceTimersByTime(400);
      result.current.setProp('h', 'id', str('ab'));
    });
    await act(async () => {
      await result.current.undo();
    });
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({});
    await act(async () => {
      await result.current.undo();
    });
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({});
    unmount();
  });

  test('the same key after 800 ms is a new undo step', async () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('a'));
    });
    act(() => {
      vi.advanceTimersByTime(801);
      result.current.setProp('h', 'id', str('ab'));
    });
    await act(async () => {
      await result.current.undo();
    });
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ id: str('a') });
    unmount();
  });
});

describe('usePageModel — history cap', () => {
  test('keeps 100 snapshot entries and drops the oldest', async () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    for (let i = 0; i < 101; i++) {
      act(() => {
        result.current.setProp('h', `p${i}`, str('x'));
      });
    }
    for (let i = 0; i < 100; i++) {
      await act(async () => {
        await result.current.undo();
      });
    }
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ p0: str('x') });
    await act(async () => {
      await result.current.undo();
    });
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ p0: str('x') });
    unmount();
  });
});

describe('usePageModel — pushCommand', () => {
  test('registers a command on the same stack as snapshots', async () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    const undo = vi.fn(async () => {});
    const redo = vi.fn(async () => {});
    act(() => {
      result.current.pushCommand({ label: 'css', undo, redo });
    });
    await act(async () => {
      await result.current.undo();
    });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ id: str('hero') });
    await act(async () => {
      await result.current.undo();
    });
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({});
    await act(async () => {
      await result.current.redo();
    });
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ id: str('hero') });
    await act(async () => {
      await result.current.redo();
    });
    expect(redo).toHaveBeenCalledTimes(1);
    unmount();
  });
});

describe('usePageModel — mutations', () => {
  // Happy-path tree outcomes live in page-model.test.ts; keep hook-edge cases only.

  test('refused removeNode surfaces the error toast and leaves the tree', () => {
    const { result, showToast, unmount } = mount();
    const chunk: Node = { id: 'g', kind: 'chunk-group', name: 'hero', chunkFile: 'hero.astro', children: [] };
    act(() => {
      result.current.setPageState(editable(page([chunk])));
    });
    act(() => {
      result.current.removeNode('g');
    });
    expect(showToast).toHaveBeenCalledWith(
      'This section comes from the page frontmatter — remove it from the code instead.',
      'error'
    );
    expect(result.current.pageState?.model?.nodes).toHaveLength(1);
    expect(result.current.pageState?.dirty).toBeFalsy();
    unmount();
  });
});

describe('usePageModel — persistPage on redo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('flushes persistPage immediately on redo', async () => {
    const { result, persistPage, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    await act(async () => {
      await result.current.undo();
      await vi.advanceTimersByTimeAsync(0);
    });
    persistPage.mockClear();
    await act(async () => {
      await result.current.redo();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(persistPage).toHaveBeenCalledTimes(1);
    const redone = persistPage.mock.calls[0][1];
    expect(propsOf(redone.nodes[0])).toEqual({ id: str('hero') });
    unmount();
  });
});

describe('usePageModel — flushSave', () => {
  test('persists the dirty model without waiting for the typing debounce', async () => {
    const { result, persistPage, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    expect(persistPage).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.flushSave();
    });
    expect(persistPage).toHaveBeenCalledTimes(1);
    expect(persistPage).toHaveBeenCalledWith(
      PAGE_PATH,
      expect.objectContaining({
        nodes: [expect.objectContaining({ id: 'h', props: { id: str('hero') } })],
      }),
      null,
    );
    unmount();
  });
});

describe('usePageModel — source after a tree save (#758)', () => {
  test('pageState.source becomes the text the save wrote', async () => {
    const { result, persistPage, unmount } = mount();
    persistPage.mockImplementation(async () => ({ ok: true, source: '<h1 id="hero"></h1>\n', digest: 'b'.repeat(64) }));
    act(() => {
      result.current.setPageState({ ...editable(page([element('h', 'h1')])), source: '<h1></h1>\n' });
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    await act(async () => {
      await result.current.flushSave();
    });
    expect(result.current.pageState?.source).toBe('<h1 id="hero"></h1>\n');
    expect(result.current.pageState?.dirty).toBe(false);
    unmount();
  });

  test('a save that lands after a page switch leaves the new page’s source alone', async () => {
    const { result, persistPage, unmount } = mount();
    let finish: (src: { ok: true; source: string; digest: string }) => void = () => {};
    persistPage.mockImplementation(() => new Promise((res) => { finish = res; }));
    act(() => {
      result.current.setPageState({ ...editable(page([element('h', 'h1')])), source: 'old' });
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    let saving: Promise<void> = Promise.resolve();
    act(() => {
      saving = result.current.flushSave();
    });
    act(() => {
      result.current.setPageState({ editable: true, path: 'src/pages/other.astro', model: page([]), source: 'other' });
    });
    await act(async () => {
      finish({ ok: true, source: '<h1 id="hero"></h1>\n', digest: 'c'.repeat(64) });
      await saving;
    });
    expect(result.current.pageState?.source).toBe('other');
    unmount();
  });
});

describe('usePageModel — an edit made while a save is in flight (#758)', () => {
  test('stays dirty and is saved next, so source catches up with the model', async () => {
    const { result, persistPage, unmount } = mount();
    let finish: (src: { ok: true; source: string; digest: string }) => void = () => {};
    persistPage.mockImplementationOnce(() => new Promise((res) => { finish = res; }));
    act(() => {
      result.current.setPageState({ ...editable(page([element('h', 'h1')])), source: '<h1></h1>\n' });
    });
    act(() => {
      result.current.setProp('h', 'id', str('a'));
    });
    let saving: Promise<void> = Promise.resolve();
    act(() => {
      saving = result.current.flushSave();
    });
    act(() => {
      result.current.setProp('h', 'id', str('b'));
    });
    await act(async () => {
      finish({ ok: true, source: '<h1 id="a"></h1>\n', digest: 'd'.repeat(64) });
      await saving;
    });
    expect(result.current.pageState?.dirty, 'the second edit is not on disk yet').toBe(true);
    unmount();
  });
});

describe('usePageModel — two flushes at once', () => {
  test('the second waits for the first and saves against the digest it wrote', async () => {
    const { result, persistPage, unmount } = mount();
    let finish: (src: { ok: true; source: string; digest: string }) => void = () => {};
    persistPage.mockImplementationOnce(() => new Promise((res) => { finish = res; }));
    persistPage.mockImplementationOnce(async () => ({ ok: true, source: '<h1 id="b"></h1>\n', digest: 'f'.repeat(64) }));
    act(() => {
      result.current.setPageState({ ...editable(page([element('h', 'h1')])), source: '<h1></h1>\n' });
    });
    act(() => {
      result.current.setProp('h', 'id', str('a'));
    });
    let first: Promise<void> = Promise.resolve();
    let second: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.flushSave();
    });
    act(() => {
      result.current.setProp('h', 'id', str('b'));
    });
    act(() => {
      second = result.current.flushSave();
    });
    expect(persistPage).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ ok: true, source: '<h1 id="a"></h1>\n', digest: 'e'.repeat(64) });
      await first;
      await second;
    });
    expect(persistPage).toHaveBeenCalledTimes(2);
    expect(persistPage.mock.calls[1]?.[2]).toBe('e'.repeat(64));
    expect(result.current.pageState?.dirty).toBe(false);
    unmount();
  });
});

describe('usePageModel — dropPageHistory', () => {
  test('drops model snapshots and keeps command entries', async () => {
    const { result, unmount } = mount();
    const undo = vi.fn();
    const redo = vi.fn();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
      result.current.pushCommand({ label: 'css', undo, redo });
    });
    expect(result.current.canUndo()).toBe(true);
    act(() => {
      result.current.dropPageHistory();
    });
    await act(async () => {
      await result.current.undo();
    });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ id: str('hero') });
    unmount();
  });
});

describe('usePageModel — applyMutation', () => {
  test('applies a caller-provided model result and marks the page dirty', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.applyMutation((model: PageModel) => ({
        model: {
          ...model,
          nodes: [...model.nodes, element('p', 'p')],
        },
      }), { label: 'Insert p' });
    });
    expect(result.current.pageState?.model?.nodes.map((n: Node) => n.id)).toEqual(['h', 'p']);
    expect(result.current.pageState?.dirty).toBe(true);
    unmount();
  });

  test('extendUndo wraps the page edit into one undo step that still restores the model', async () => {
    const { result, unmount } = mount();
    const calls: string[] = [];
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.applyMutation(
        (model: PageModel) => ({ model: { ...model, nodes: [element('c', 'Card')] } }),
        {
          label: 'Convert to component Card',
          immediate: true,
          extendUndo: (edit) => ({
            ...edit,
            undo: async () => {
              await edit.undo();
              calls.push('file-undo');
            },
            redo: async () => {
              calls.push('file-redo');
              await edit.redo();
            },
          }),
        }
      );
    });
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.pageState?.model?.nodes.map((n: Node) => n.id)).toEqual(['h']);
    expect(result.current.canUndo()).toBe(false);
    await act(async () => {
      await result.current.redo();
    });
    expect(result.current.pageState?.model?.nodes.map((n: Node) => n.id)).toEqual(['c']);
    expect(calls).toEqual(['file-undo', 'file-redo']);
    unmount();
  });

  test('an extended page edit is still dropped with the page history', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.applyMutation((model: PageModel) => ({ model }), { label: 'x', extendUndo: (edit) => edit });
    });
    act(() => {
      result.current.dropPageHistory();
    });
    expect(result.current.canUndo()).toBe(false);
    unmount();
  });
});

describe('usePageModel — the first element-class edit is one undo step (#1363)', () => {
  const IMPORT = "import '../styles/elements.css';";
  const RULE = '.ace-k3f9q28b {\n  color: red;\n}\n';
  const importSheet = importElementSheet('/p', '/p/src/pages/index.astro');
  const ACE = 'ace-k3f9q28b';
  if (!isElementClass(ACE)) throw new Error(`${ACE} is not an element class`);

  function sheetWrite(sheet: { css: string }, before: string, after: string): UndoExtender {
    return (edit) => ({
      ...edit,
      undo: async () => {
        await edit.undo();
        sheet.css = before;
      },
      redo: async () => {
        await edit.redo();
        sheet.css = after;
      },
    });
  }

  test('one undo takes back the class, the import and the rule, and redo restores all three', async () => {
    const { result, unmount } = mount();
    const sheet = { css: RULE };
    const current = () => result.current.pageState?.model ?? page();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      commitElementSheet(
        { applyMutation: result.current.applyMutation, importElementSheet: importSheet },
        { adds: [{ nodeId: 'h', className: ACE }], extendUndo: sheetWrite(sheet, '', RULE) },
      );
    });
    expect(result.current.historySteps).toEqual({ past: ['Add class ace-k3f9q28b'], future: [] });
    expect([...classesIn(current().nodes)]).toEqual(['ace-k3f9q28b']);
    expect(current().extraFrontmatter).toContain(IMPORT);
    await act(async () => {
      await result.current.undo();
    });
    expect([...classesIn(current().nodes)]).toEqual([]);
    expect(current().extraFrontmatter ?? '').not.toContain(IMPORT);
    expect(sheet.css).toBe('');
    expect(result.current.canUndo()).toBe(false);
    await act(async () => {
      await result.current.redo();
    });
    expect([...classesIn(current().nodes)]).toEqual(['ace-k3f9q28b']);
    expect(current().extraFrontmatter).toContain(IMPORT);
    expect(sheet.css).toBe(RULE);
    unmount();
  });

  test('a page that already has the class and the import keeps one sheet row and is not saved', async () => {
    const { result, persistPage, unmount } = mount();
    const sheet = { css: RULE };
    const classed = page([element('h', 'h1', { class: str('ace-k3f9q28b') })], { extraFrontmatter: `${IMPORT}\n` });
    act(() => {
      result.current.setPageState(editable(classed));
    });
    act(() => {
      commitElementSheet(
        { applyMutation: result.current.applyMutation, importElementSheet: importSheet },
        { adds: [], extendUndo: sheetWrite(sheet, '', RULE) },
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(result.current.historySteps).toEqual({ past: ['Edit styles (src/styles/elements.css)'], future: [] });
    expect(result.current.pageState?.dirty).toBeFalsy();
    expect(persistPage).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.undo();
    });
    expect(sheet.css).toBe('');
    expect(result.current.pageState?.model).toBe(classed);
    unmount();
  });
});

describe('usePageModel — paste is one undo step (#759)', () => {
  test('one undo after a paste removes the pasted node', async () => {
    const { result, unmount, showToast } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    await act(async () => {
      await pasteNode(
        {
          applyMutation: result.current.applyMutation,
          copyClassSheets: vi.fn(async () => undefined),
          importElementSheet: (m) => m,
          pageRepo: { rebaseImport: vi.fn() },
          resolveImportPath: vi.fn(),
          showToast,
          setSelectedId: vi.fn(),
        },
        {
          clipboard: { node: element('src', 'p'), vars: [] },
          model: result.current.pageState!.model!,
          selectedId: null,
          currentPagePath: PAGE_PATH,
          insertables: [],
        }
      );
    });
    expect(result.current.pageState?.model?.nodes).toHaveLength(2);
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.pageState?.model?.nodes.map((n: Node) => n.id)).toEqual(['h']);
    expect(result.current.canUndo()).toBe(false);
    unmount();
  });

  test('a paste that strips lost loop bindings is still one undo step', async () => {
    const { result, unmount, showToast } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    await act(async () => {
      await pasteNode(
        {
          applyMutation: result.current.applyMutation,
          copyClassSheets: vi.fn(async () => undefined),
          importElementSheet: (m) => m,
          pageRepo: { rebaseImport: vi.fn() },
          resolveImportPath: vi.fn(),
          showToast,
          setSelectedId: vi.fn(),
        },
        {
          clipboard: {
            node: element('src', 'a', { href: { type: 'expr', value: 'item.url' } }),
            vars: ['item'],
          },
          model: result.current.pageState!.model!,
          selectedId: null,
          currentPagePath: PAGE_PATH,
          insertables: [],
        }
      );
    });
    const pasted = result.current.pageState?.model?.nodes[1];
    expect(propsOf(pasted)?.['href']).toBeUndefined();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Removed 1 binding'), 'info');
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.pageState?.model?.nodes.map((n: Node) => n.id)).toEqual(['h']);
    expect(result.current.canUndo()).toBe(false);
    unmount();
  });

  test('a mutation that leaves the model unchanged records no undo step', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.applyMutation((model: PageModel) => ({ model }), { label: 'x' });
    });
    expect(result.current.canUndo()).toBe(false);
    expect(result.current.pageState?.dirty).toBeFalsy();
    unmount();
  });
});

describe('usePageModel — canUndo / canRedo', () => {
  test('canUndo is true after a mutation and canRedo is true after undo', async () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    expect(result.current.canUndo()).toBe(false);
    expect(result.current.canRedo()).toBe(false);
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    expect(result.current.canUndo()).toBe(true);
    expect(result.current.canRedo()).toBe(false);
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.canUndo()).toBe(false);
    expect(result.current.canRedo()).toBe(true);
    unmount();
  });
});

describe('usePageModel — historySteps (#761, #762)', () => {
  // The title bar greys its buttons out and lists the steps from this, so it
  // has to re-render the consumer — canUndo()/canRedo() are only good inside a handler.
  test('tracks past and future labels through record, undo, redo and a page switch', async () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    expect(result.current.historySteps).toEqual({ past: [], future: [] });
    act(() => {
      result.current.setProp('h', 'id', str('hero'));
    });
    expect(result.current.historySteps).toEqual({ past: ['Edit id on h1'], future: [] });
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.historySteps).toEqual({ past: [], future: ['Edit id on h1'] });
    await act(async () => {
      await result.current.redo();
    });
    expect(result.current.historySteps).toEqual({ past: ['Edit id on h1'], future: [] });
    act(() => {
      result.current.dropPageHistory();
    });
    expect(result.current.historySteps).toEqual({ past: [], future: [] });
    unmount();
  });

  test('an external command counts too, under its own label', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.pushCommand({ label: 'Add breakpoint Tablet', undo: () => {}, redo: () => {} });
    });
    expect(result.current.historySteps).toEqual({ past: ['Add breakpoint Tablet'], future: [] });
    unmount();
  });

  test('applyMutation records the label it is given', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.applyMutation((m) => ({ model: { ...m } }), { label: 'Paste h2' });
    });
    expect(result.current.historySteps.past).toEqual(['Paste h2']);
    unmount();
  });

  test('future is listed in the order redo would replay it', async () => {
    const { result, unmount } = mount();
    for (const label of ['a', 'b', 'c']) {
      act(() => {
        result.current.pushCommand({ label, undo: () => {}, redo: () => {} });
      });
    }
    await act(async () => {
      await result.current.undo();
      await result.current.undo();
    });
    expect(result.current.historySteps).toEqual({ past: ['a'], future: ['b', 'c'] });
    unmount();
  });

  test('a coalesced burst is one row', () => {
    vi.useFakeTimers();
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('a'));
    });
    act(() => {
      vi.advanceTimersByTime(100);
      result.current.setProp('h', 'id', str('ab'));
    });
    expect(result.current.historySteps.past).toEqual(['Edit id on h1']);
    unmount();
    vi.useRealTimers();
  });
});

describe('usePageModel — label edits (#1375)', () => {
  test('a label edit names the element by its tag and first shared class, and a burst is one row', () => {
    vi.useFakeTimers();
    const { result, unmount } = mount();
    const card = { ...element('c', 'div'), props: { class: str('ace-t3h83t4f card') } };
    act(() => {
      result.current.setPageState(editable(page([card])));
    });
    act(() => {
      result.current.setComment('c', 'He');
    });
    act(() => {
      vi.advanceTimersByTime(100);
      result.current.setComment('c', 'Hero');
    });
    expect(result.current.historySteps.past).toEqual(['Rename label on div.card']);
    act(() => {
      vi.advanceTimersByTime(2000);
      result.current.setProp('c', 'id', str('top'));
    });
    expect(result.current.historySteps.past).toEqual(['Rename label on div.card', 'Edit id on div / Hero']);
    unmount();
    vi.useRealTimers();
  });
});

describe('usePageModel — goTo (#762)', () => {
  function seeded() {
    const view = mount();
    const calls: string[] = [];
    for (const label of ['a', 'b', 'c', 'd']) {
      act(() => {
        view.result.current.pushCommand({
          label,
          undo: () => void calls.push(`undo ${label}`),
          redo: () => void calls.push(`redo ${label}`),
        });
      });
    }
    return { ...view, calls };
  }

  test('going back undoes step by step, newest first', async () => {
    const { result, calls, unmount } = seeded();
    await act(async () => {
      await result.current.goTo(1);
    });
    expect(calls).toEqual(['undo d', 'undo c', 'undo b']);
    expect(result.current.historySteps).toEqual({ past: ['a'], future: ['b', 'c', 'd'] });
    unmount();
  });

  test('going forward redoes step by step, oldest first', async () => {
    const { result, calls, unmount } = seeded();
    await act(async () => {
      await result.current.goTo(0);
    });
    calls.length = 0;
    await act(async () => {
      await result.current.goTo(3);
    });
    expect(calls).toEqual(['redo a', 'redo b', 'redo c']);
    expect(result.current.historySteps).toEqual({ past: ['a', 'b', 'c'], future: ['d'] });
    unmount();
  });

  test('the current point and out-of-range targets are clamped no-ops past the ends', async () => {
    const { result, calls, unmount } = seeded();
    await act(async () => {
      await result.current.goTo(4);
    });
    expect(calls).toEqual([]);
    await act(async () => {
      await result.current.goTo(-5);
    });
    expect(result.current.historySteps.past).toEqual([]);
    await act(async () => {
      await result.current.goTo(99);
    });
    expect(result.current.historySteps.past).toEqual(['a', 'b', 'c', 'd']);
    unmount();
  });

  test('a page edit lands on the right tree', async () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setProp('h', 'id', str('a'));
    });
    act(() => {
      result.current.setProp('h', 'title', str('t'));
    });
    act(() => {
      result.current.setProp('h', 'lang', str('en'));
    });
    await act(async () => {
      await result.current.goTo(1);
    });
    expect(propsOf(result.current.pageState?.model?.nodes[0])).toEqual({ id: str('a') });
    unmount();
  });
});

describe('usePageModel — setSource', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('writes raw source and persistSource after the typing debounce', async () => {
    const { result, persistSource, unmount } = mount();
    act(() => {
      result.current.setPageState({
        editable: false,
        path: PAGE_PATH,
        source: '<h1>Old</h1>',
      });
    });
    act(() => {
      result.current.setSource('<h1>New</h1>');
    });
    expect(result.current.pageState?.source).toBe('<h1>New</h1>');
    expect(result.current.pageState?.dirty).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(persistSource).toHaveBeenCalledTimes(1);
    expect(persistSource).toHaveBeenCalledWith(PAGE_PATH, '<h1>New</h1>', null);
    unmount();
  });
});

describe('usePageModel — dropdown previews are not undo steps (#762)', () => {
  // A dropdown previews each option it hovers by writing it; only the pick is
  // an edit. The pick's one step undoes back past every preview.
  async function seeded() {
    const view = mount();
    act(() => {
      view.result.current.setPageState(editable(page([element('s', 'Section', { theme: str('light') })])));
    });
    return view;
  }
  const theme = (r: ReturnType<typeof mount>['result']) => propsOf(r.current.pageState?.model?.nodes[0])?.theme;

  test('hovering options writes them but records nothing', async () => {
    const { result, unmount } = await seeded();
    act(() => asPreview(() => result.current.setProp('s', 'theme', str('dark'), true)));
    act(() => asPreview(() => result.current.setProp('s', 'theme', str('brand'), true)));
    expect(theme(result)).toEqual(str('brand'));
    expect(result.current.historySteps.past).toEqual([]);
    unmount();
  });

  test('the pick is one step, and undo goes back to before the previews', async () => {
    vi.useFakeTimers();
    const { result, unmount } = await seeded();
    act(() => asPreview(() => result.current.setProp('s', 'theme', str('dark'), true)));
    act(() => vi.advanceTimersByTime(2000));
    act(() => asPreview(() => result.current.setProp('s', 'theme', str('brand'), true)));
    act(() => vi.advanceTimersByTime(2000));
    act(() => result.current.setProp('s', 'theme', str('brand'), true));
    expect(result.current.historySteps.past).toEqual(['Edit theme on Section']);
    await act(async () => {
      await result.current.undo();
    });
    expect(theme(result)).toEqual(str('light'));
    unmount();
    vi.useRealTimers();
  });

  test('a preview reverted on dismiss leaves no step behind', async () => {
    const { result, unmount } = await seeded();
    act(() => asPreview(() => result.current.setProp('s', 'theme', str('dark'), true)));
    act(() => asPreview(() => result.current.setProp('s', 'theme', str('light'), true)));
    expect(theme(result)).toEqual(str('light'));
    expect(result.current.historySteps.past).toEqual([]);
    unmount();
  });

  test('a preview base never leaks past another change of the page', async () => {
    const { result, unmount } = await seeded();
    act(() => asPreview(() => result.current.setProp('s', 'theme', str('dark'), true)));
    act(() => {
      result.current.setPageState(editable(page([element('s', 'Section', { theme: str('other') })])));
    });
    act(() => result.current.setProp('s', 'theme', str('brand'), true));
    await act(async () => {
      await result.current.undo();
    });
    expect(theme(result)).toEqual(str('other'));
    unmount();
  });
});

describe('usePageModel — the source while a page write is in flight', () => {
  const DISK = "---\nconst title = 'Hi';\n---\n<main>\n    <h1   id=\"t\">{title}</h1>\n  <p>Body</p>\n</main>\n";
  const PLANNED = "---\nconst title = 'Hi';\n---\n<main>\n    <h1   id=\"t\" class=\"big\">{title}</h1>\n  <p>Body</p>\n</main>\n";
  const DIGEST = 'd'.repeat(64);
  afterEach(() => {
    dialog.answer = () => Promise.resolve(false);
  });

  function opened() {
    const parsed = parsePage(DISK);
    if (!parsed.editable) throw new Error(parsed.reason);
    const h1 = parsed.model.nodes[0]?.kind === 'element' ? parsed.model.nodes[0].children?.[0] : undefined;
    if (!h1) throw new Error('no h1');
    return { state: { ...editable(parsed.model), source: DISK, digest: DIGEST }, h1: h1.id };
  }

  async function editAndSave(result: ReturnType<typeof mount>['result']) {
    const { state, h1 } = opened();
    act(() => {
      result.current.setPageState(state);
    });
    act(() => {
      result.current.setProp(h1, 'class', str('big'));
    });
    await act(async () => {
      void result.current.flushSave();
    });
  }

  test('shows the planned bytes before the write returns', async () => {
    const { result, persistPage, unmount } = mount();
    persistPage.mockImplementation(() => new Promise(() => {}));
    await editAndSave(result);
    expect(result.current.pageState?.source).toBe(PLANNED);
    unmount();
  });

  test('a failed write reloads from disk', async () => {
    const reloadFromDisk = vi.fn(async () => {});
    const { result, persistPage, unmount } = mount([], reloadFromDisk);
    persistPage.mockResolvedValue({ ok: false, code: 'error', message: 'disk full' });
    await editAndSave(result);
    expect(reloadFromDisk).toHaveBeenCalledTimes(1);
    unmount();
  });

  test('a conflict settled with Reload ends on the disk bytes', async () => {
    const ONDISK = '<p>Changed elsewhere</p>\n';
    const diskDigest = 'e'.repeat(64);
    if (!isDigest(diskDigest)) throw new Error('bad digest');
    let pick: (answer: ConfirmDialogResult) => void = () => {};
    dialog.answer = () => new Promise((resolve) => (pick = resolve));
    const { result, persistPage, unmount } = mount([], async () => {
      result.current.setPageState({ editable: false, path: PAGE_PATH, source: ONDISK, digest: diskDigest });
    });
    persistPage.mockResolvedValue({ ok: false, code: 'conflict', message: 'changed', diskDigest, diskText: ONDISK, localText: PLANNED });
    await editAndSave(result);
    expect(result.current.pageState?.source).toBe(PLANNED);
    await act(async () => {
      pick(false);
    });
    expect(result.current.pageState?.source).toBe(ONDISK);
    unmount();
  });
});
