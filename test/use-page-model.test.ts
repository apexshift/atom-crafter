// @vitest-environment jsdom
// usePageModel: state, history, and save scheduling. Tests go through
// renderHook and only assert what the hook exposes.

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { usePageModel } from '../src/usePageModel';
import type { PageModel, Node, PropValue, Insertable } from '../src/pageModel';

const str = (value: string): PropValue => ({ type: 'string', value });

function element(
  id: string,
  name: string,
  props: Node['props'] = {},
  children: Node[] | null = []
): Node {
  return { id, kind: 'element', name, props, children };
}

function page(nodes: Node[], extra: Partial<PageModel> = {}): PageModel {
  return { nodes, imports: extra.imports ?? [], ...extra };
}

const PAGE_PATH = 'src/pages/index.astro';

function editable(model: PageModel) {
  return { editable: true as const, path: PAGE_PATH, model };
}

function renderHook<T>(hook: () => T) {
  const result: { current: T } = { current: undefined as T };
  function Harness() {
    result.current = hook();
    return null;
  }
  const container = document.createElement('div');
  const root: Root = createRoot(container);
  act(() => {
    root.render(React.createElement(Harness));
  });
  return {
    result,
    unmount() {
      act(() => {
        root.unmount();
      });
    },
  };
}

function mount(insertables: Insertable[] = []) {
  const persistPage = vi.fn(async () => {});
  const persistSource = vi.fn(async () => {});
  const showToast = vi.fn();
  const view = renderHook(() =>
    usePageModel({ insertables, showToast, persistPage, persistSource })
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
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({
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
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({ class: str('title') });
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
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({ id: str('hero') });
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
      })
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
    const undone = (persistPage.mock.calls as any)[0][1] as PageModel;
    expect(undone.nodes[0].props).toEqual({});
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
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({ id: str('hero') });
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
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({ id: str('hero') });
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
});

describe('usePageModel — toast', () => {
  test('surfaces a moveNode toast through showToast', () => {
    const { result, showToast, unmount } = mount();
    const item = {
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
      result.current.setSelectedId('b');
    });
    act(() => {
      result.current.removeNode('b');
    });
    expect(result.current.pageState?.model?.nodes.map((n: Node) => n.id)).toEqual(['a', 'c']);
    expect(result.current.selectedId).toBe('c');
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
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({});
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({});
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
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({ id: str('a') });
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
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({ p0: str('x') });
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({ p0: str('x') });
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
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({ id: str('hero') });
    await act(async () => {
      await result.current.undo();
    });
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({});
    await act(async () => {
      await result.current.redo();
    });
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({ id: str('hero') });
    await act(async () => {
      await result.current.redo();
    });
    expect(redo).toHaveBeenCalledTimes(1);
    unmount();
  });
});

describe('usePageModel — mutations', () => {
  test('setProps writes several props in one result', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('img', 'img')])));
    });
    act(() => {
      result.current.setProps('img', { src: str('/hero.png'), alt: str('Hero') });
    });
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({
      src: str('/hero.png'),
      alt: str('Hero'),
    });
    unmount();
  });

  test('renameProp renames an attribute in place', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(
        editable(page([element('a', 'a', { class: str('link'), href: str('/x'), target: str('_blank') })]))
      );
    });
    act(() => {
      result.current.renameProp('a', 'href', 'src');
    });
    expect(Object.keys(result.current.pageState?.model?.nodes[0].props || {})).toEqual([
      'class',
      'src',
      'target',
    ]);
    unmount();
  });

  test('setNodeText sets a text node value', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([{ id: 't', kind: 'text', value: 'Hello' }])));
    });
    act(() => {
      result.current.setNodeText('t', 'World');
    });
    expect(result.current.pageState?.model?.nodes[0].value).toBe('World');
    unmount();
  });

  test('setComment inserts a comment node above the target', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setComment('h', 'Hero');
    });
    expect(result.current.pageState?.model?.nodes[0]).toMatchObject({ kind: 'comment', value: ' Hero ' });
    expect(result.current.pageState?.model?.nodes[1].id).toBe('h');
    unmount();
  });

  test('setFrontmatter extracts imports and leftover code', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setFrontmatter("import Card from '@/components/Card.astro';\nconst year = 2026;");
    });
    expect(result.current.pageState?.model?.imports).toEqual([
      { name: 'Card', path: '@/components/Card.astro' },
    ]);
    expect(result.current.pageState?.model?.extraFrontmatter).toBe('const year = 2026;');
    unmount();
  });

  test('setExtraFrontmatter writes the non-import code', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.setExtraFrontmatter('const year = 2026;');
    });
    expect(result.current.pageState?.model?.extraFrontmatter).toBe('const year = 2026;');
    unmount();
  });

  test('moveNode places the node in the given parent', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('s', 'section'), element('p', 'p')])));
    });
    act(() => {
      result.current.moveNode('p', { parentId: 's', index: 0 });
    });
    expect(result.current.pageState?.model?.nodes.map((n: Node) => n.id)).toEqual(['s']);
    expect(result.current.pageState?.model?.nodes[0].children?.map((n: Node) => n.id)).toEqual(['p']);
    unmount();
  });

  test('duplicateNode inserts a clone after the source', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('a', 'div', { class: str('x') }), element('b', 'div')])));
    });
    act(() => {
      result.current.duplicateNode('a');
    });
    const ids = result.current.pageState?.model?.nodes.map((n: Node) => n.id) || [];
    expect(ids).toHaveLength(3);
    expect(ids[0]).toBe('a');
    expect(ids[2]).toBe('b');
    expect(ids[1]).not.toBe('a');
    expect(result.current.pageState?.model?.nodes[1].props).toEqual({ class: str('x') });
    unmount();
  });

  test('changeElementTag switches the tag', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(
        editable(page([element('img', 'img', { src: str('/a.png'), class: str('hero') })]))
      );
    });
    act(() => {
      result.current.changeElementTag('img', 'div');
    });
    expect(result.current.pageState?.model?.nodes[0]).toMatchObject({ kind: 'element', name: 'div' });
    unmount();
  });

  test('changeNodeKind promotes an element using insertables', () => {
    const { result, unmount } = mount([{ name: 'Card', path: '@/components/Card.astro' }]);
    act(() => {
      result.current.setPageState(editable(page([element('d', 'div')])));
    });
    act(() => {
      result.current.changeNodeKind('d', 'Card');
    });
    expect(result.current.pageState?.model?.nodes[0]).toMatchObject({ kind: 'component', name: 'Card' });
    expect(result.current.pageState?.model?.imports).toEqual([
      { name: 'Card', path: '@/components/Card.astro' },
    ]);
    unmount();
  });

  test('toggleElseBranch adds an else branch', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(
        editable(
          page([
            {
              id: 'c',
              kind: 'cond',
              test: 'href',
              op: '&&',
              children: [{ id: 'then', kind: 'branch', name: 'then', children: [element('a', 'a')] }],
            },
          ])
        )
      );
    });
    act(() => {
      result.current.toggleElseBranch('c', true);
    });
    expect(result.current.pageState?.model?.nodes[0].op).toBe('?');
    expect(result.current.pageState?.model?.nodes[0].children).toHaveLength(2);
    unmount();
  });

  test('setNodeContent sets the first text child', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(
        editable(page([element('p', 'p', {}, [{ id: 't', kind: 'text', value: 'Hi' }])]))
      );
    });
    act(() => {
      result.current.setNodeContent('p', 'Hello');
    });
    expect(result.current.pageState?.model?.nodes[0].children?.[0].value).toBe('Hello');
    unmount();
  });

  test('setNodeInline replaces children', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(
        editable(page([element('p', 'p', {}, [{ id: 'old', kind: 'text', value: 'old' }])]))
      );
    });
    act(() => {
      result.current.setNodeInline('p', [{ id: '', kind: 'text', value: 'new' }]);
    });
    expect(result.current.pageState?.model?.nodes[0].children?.[0].value).toBe('new');
    expect(result.current.pageState?.model?.nodes[0].children?.[0].id).not.toBe('old');
    unmount();
  });

  test('changeLayout wraps the page in a layout component', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('h', 'h1')])));
    });
    act(() => {
      result.current.changeLayout({ name: 'Base', importPath: '@/layouts/Base.astro' });
    });
    expect(result.current.pageState?.model?.nodes[0]).toMatchObject({
      id: 'layout',
      kind: 'component',
      name: 'Base',
    });
    unmount();
  });

  test('refused removeNode surfaces the error toast and leaves the tree', () => {
    const { result, showToast, unmount } = mount();
    const chunk: Node = { id: 'g', kind: 'chunk-group', name: 'hero', children: [] };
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
    const redone = (persistPage.mock.calls as any)[0][1] as PageModel;
    expect(redone.nodes[0].props).toEqual({ id: str('hero') });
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
      })
    );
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
    expect(result.current.pageState?.model?.nodes[0].props).toEqual({ id: str('hero') });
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
      }));
    });
    expect(result.current.pageState?.model?.nodes.map((n: Node) => n.id)).toEqual(['h', 'p']);
    expect(result.current.pageState?.dirty).toBe(true);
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

describe('usePageModel — duplicateNode selection', () => {
  test('selects the inserted clone', () => {
    const { result, unmount } = mount();
    act(() => {
      result.current.setPageState(editable(page([element('a', 'div'), element('b', 'div')])));
      result.current.setSelectedId('a');
    });
    act(() => {
      result.current.duplicateNode('a');
    });
    expect(result.current.selectedId).not.toBe('a');
    expect(result.current.selectedId).toBe(result.current.pageState?.model?.nodes[1].id);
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
    expect(persistSource).toHaveBeenCalledWith(PAGE_PATH, '<h1>New</h1>');
    unmount();
  });
});
