// @vitest-environment jsdom
// Smoke tests for useCanvasActionHandlers. Verify that insertItem calls
// applyMutation with the right mutation shape for element, component, and map
// item types. Tests exercise wiring only — the pure logic inside placeInsert
// and canvasClickAction has its own test files.

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  useCanvasActionHandlers,
  type CanvasActionHandlersDeps,
} from '../../electron-renderer/app/canvas/useCanvasActionHandlers';
import { usePageStore } from '../../electron-renderer/client/page/usePageStore';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore';
import { useWorkspaceStore } from '../../electron-renderer/client/workspace/useWorkspaceStore';
import type { PageModel, Node } from '../../engine/page/pageModel';
import { page } from '../helpers/pageModel.ts';
import { kindOf } from '../helpers/nodes';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function element(id: string, name: string): Node {
  return { id, kind: 'element', name, props: {}, children: [] };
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
  return {
    result: {
      get current(): T {
        if (captured === undefined) throw new Error('renderHook: not yet rendered');
        return captured;
      },
    },
    unmount() {
      act(() => { root.unmount(); });
    },
  };
}

/** Build hook deps with vi.fn() mocks and an editable page state. */
function makeDeps(model: PageModel = page([])): CanvasActionHandlersDeps {
  return {
    applyMutation: vi.fn((run) => run(model)), // call run so captured nodeIds work
    showToast: vi.fn(),
    propsNeededFor: vi.fn(() => []),
    pageState: { editable: true, model, path: 'src/pages/index.astro' },
    openFile: vi.fn(async () => true),
    closeComponent: vi.fn(async () => {}),
  };
}

// ---------------------------------------------------------------------------
// Setup: reset stores between tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  useSelectionStore.setState({ selectedIds: [] });
  useWorkspaceStore.setState({ insertOpen: true }); // should be closed by insertItem
  usePageStore.setState({
    scan: { pages: [], layouts: [], components: [] },
    currentPage: null,
    editStack: [],
    project: null,
  });
});

// ---------------------------------------------------------------------------
// insertItem — element
// ---------------------------------------------------------------------------

describe('useCanvasActionHandlers — insertItem element', () => {
  test('calls applyMutation with an element node', () => {
    const model = page([]);
    const deps = makeDeps(model);
    const { result, unmount } = renderHook(() =>
      useCanvasActionHandlers(deps),
    );

    act(() => {
      result.current.insertItem({
        type: 'element',
        icon: null,
        tag: 'section',
        label: 'Section',
        cat: 'element',
      });
    });

    expect(deps.applyMutation).toHaveBeenCalled();

    // The mutation function receives the model — capture what it was called with
    const run = vi.mocked(deps.applyMutation).mock.calls[0]![0];
    const applied = run(model);
    expect(applied.model.nodes).toHaveLength(1);
    expect(applied.model.nodes[0].kind).toBe('element');
    expect(kindOf(applied.model.nodes[0], 'element').name).toBe('section');

    unmount();
  });
});

// ---------------------------------------------------------------------------
// insertItem — map
// ---------------------------------------------------------------------------

describe('useCanvasActionHandlers — insertItem map', () => {
  test('calls applyMutation with a map node', () => {
    const model = page([]);
    const deps = makeDeps(model);
    const { result, unmount } = renderHook(() =>
      useCanvasActionHandlers(deps),
    );

    act(() => {
      result.current.insertItem({
        type: 'map',
        icon: null,
        label: 'List',
        cat: 'control',
      });
    });

    expect(deps.applyMutation).toHaveBeenCalled();
    const run = vi.mocked(deps.applyMutation).mock.calls[0]![0];
    const applied = run(model);
    expect(applied.model.nodes).toHaveLength(1);
    expect(applied.model.nodes[0].kind).toBe('map');

    unmount();
  });
});

// ---------------------------------------------------------------------------
// insertItem — component (delegates to addComponent which is async/IPC)
// ---------------------------------------------------------------------------

describe('useCanvasActionHandlers — insertItem component', () => {
  test('does not call applyMutation directly (delegates to addComponent)', () => {
    const model = page([]);
    const deps = makeDeps(model);
    const { result, unmount } = renderHook(() =>
      useCanvasActionHandlers(deps),
    );

    act(() => {
      result.current.insertItem({
        type: 'component',
        icon: null,
        name: 'Card',
        label: 'Card',
        cat: 'component',
      });
    });

    // addComponent is async IPC — applyMutation is NOT called synchronously
    expect(deps.applyMutation).not.toHaveBeenCalled();

    unmount();
  });
});

// ---------------------------------------------------------------------------
// insertItem — guard: non-editable page skips mutation
// ---------------------------------------------------------------------------

describe('useCanvasActionHandlers — insertItem guard', () => {
  test('skips applyMutation when pageState is not editable', () => {
    const model = page([]);
    const deps: CanvasActionHandlersDeps = {
      applyMutation: vi.fn(),
      showToast: vi.fn(),
      propsNeededFor: vi.fn(() => []),
      pageState: { editable: false, model, path: 'src/pages/index.astro' },
      openFile: vi.fn(async () => true),
      closeComponent: vi.fn(async () => {}),
    };
    const { result, unmount } = renderHook(() =>
      useCanvasActionHandlers(deps),
    );

    act(() => {
      result.current.insertItem({
        type: 'element',
        icon: null,
        tag: 'div',
        label: 'Div',
        cat: 'element',
      });
    });

    expect(deps.applyMutation).not.toHaveBeenCalled();

    unmount();
  });
});

// ---------------------------------------------------------------------------
// insertTargetFor — returns a placement target
// ---------------------------------------------------------------------------

describe('useCanvasActionHandlers — insertTargetFor', () => {
  test('returns a target object for an empty model', () => {
    const model = page([]);
    const deps = makeDeps(model);
    const { result, unmount } = renderHook(() =>
      useCanvasActionHandlers(deps),
    );

    let target: ReturnType<typeof result.current.insertTargetFor> | undefined;
    act(() => {
      target = result.current.insertTargetFor(model, null, {
        type: 'element',
        tag: 'div',
        label: 'Div',
        cat: 'element',
      });
    });

    // placeInsert always returns an object with parentId and index
    expect(target).toBeDefined();
    expect(typeof target).toBe('object');

    unmount();
  });
});

// ---------------------------------------------------------------------------
// setInsertOpen side-effect
// ---------------------------------------------------------------------------

describe('useCanvasActionHandlers — insertFromStructure', () => {
  test('inserts a Div as the last child of the locked row', () => {
    const model = page([element('body', 'body')]);
    const deps = makeDeps(model);
    const { result, unmount } = renderHook(() => useCanvasActionHandlers(deps));

    act(() => {
      result.current.insertFromStructure({ type: 'node', nodeId: 'body' }, 'child');
    });

    expect(deps.applyMutation).toHaveBeenCalled();
    const run = vi.mocked(deps.applyMutation).mock.calls[0]![0];
    const applied = run(model);
    expect(applied.model.nodes[0] && 'children' in applied.model.nodes[0] ? applied.model.nodes[0].children?.length : 0).toBe(1);
    const child = applied.model.nodes[0] && 'children' in applied.model.nodes[0] ? applied.model.nodes[0].children?.[0] : null;
    expect(child && 'name' in child ? child.name : null).toBe('div');
    expect(applied.suggestedNextId).toBeTruthy();

    unmount();
  });
});

describe('useCanvasActionHandlers — insertItem respects insert lock', () => {
  test('places the picked item as a child of the locked row, not the later selection', () => {
    const body = element('body', 'body');
    const heading = element('h', 'h1');
    const model = page([body, heading]);
    const deps = makeDeps(model);
    useSelectionStore.getState().setSelectedId('h');
    useWorkspaceStore.setState({
      insertOpen: true,
      insertLock: { anchor: { type: 'node', nodeId: 'body' }, where: 'child' },
    });
    const { result, unmount } = renderHook(() => useCanvasActionHandlers(deps));

    act(() => {
      result.current.insertItem({
        type: 'element',
        icon: null,
        tag: 'div',
        label: 'Div',
        cat: 'element',
      });
    });

    const run = vi.mocked(deps.applyMutation).mock.calls[0]![0];
    const applied = run(model);
    const kids = applied.model.nodes[0] && 'children' in applied.model.nodes[0] ? applied.model.nodes[0].children ?? [] : [];
    expect(kids).toHaveLength(1);
    expect(kids[0] && 'name' in kids[0] ? kids[0].name : null).toBe('div');
    expect(useWorkspaceStore.getState().insertLock).toBeNull();
    expect(useWorkspaceStore.getState().insertOpen).toBe(false);

    unmount();
  });
});

describe('useCanvasActionHandlers — insertItem closes insert palette', () => {
  test('calls setInsertOpen(false) on insertItem', () => {
    const model = page([element('n1', 'div')]);
    const deps = makeDeps(model);

    useWorkspaceStore.setState({ insertOpen: true });

    const { result, unmount } = renderHook(() =>
      useCanvasActionHandlers(deps),
    );

    act(() => {
      result.current.insertItem({
        type: 'text',
        icon: null,
        label: 'Text',
        cat: 'element',
      });
    });

    expect(useWorkspaceStore.getState().insertOpen).toBe(false);

    unmount();
  });
});

describe('useCanvasActionHandlers — onSelectPath', () => {
  test('a shift click selects the range of drawn elements and a plain click replaces the list', () => {
    const model = page([element('a', 'div'), element('b', 'section'), element('layout', 'div')]);
    const deps = makeDeps(model);
    useSelectionStore.getState().setSelectedId('a');
    useSelectionStore.getState().setPseudoScope('before');
    useWorkspaceStore.setState({ manager: { view: 'pages' } });
    const { result, unmount } = renderHook(() => useCanvasActionHandlers(deps));

    act(() => {
      result.current.onSelectPath('1', { shiftKey: true });
    });

    expect(useSelectionStore.getState().selectedIds).toEqual(['a', 'b']);
    expect(useSelectionStore.getState().rangeAnchorId).toBe('a');
    expect(useSelectionStore.getState().pseudoScope).toBeNull();
    expect(useSelectionStore.getState().revealTick).toBe(1);
    expect(useWorkspaceStore.getState().manager.view).toBe('structure');

    act(() => {
      result.current.onSelectPath(null, { shiftKey: true });
    });
    expect(useSelectionStore.getState().selectedIds).toEqual(['a', 'b', 'layout']);
    expect(useSelectionStore.getState().rangeAnchorId).toBe('a');

    act(() => {
      result.current.onSelectPath('0');
    });
    expect(useSelectionStore.getState().selectedIds).toEqual(['a']);
    expect(useSelectionStore.getState().pseudoScope).toBeNull();
    expect(useSelectionStore.getState().rangeAnchorId).toBe('a');

    unmount();
  });

  test('a meta click toggles the resolved node', () => {
    const model = page([element('a', 'div'), element('b', 'section')]);
    const deps = makeDeps(model);
    useSelectionStore.getState().setSelectedId('a');
    const { result, unmount } = renderHook(() => useCanvasActionHandlers(deps));

    act(() => {
      result.current.onSelectPath('1', { metaKey: true });
    });
    expect(useSelectionStore.getState().selectedIds).toEqual(['b', 'a']);

    act(() => {
      result.current.onSelectPath('1', { metaKey: true });
    });
    expect(useSelectionStore.getState().selectedIds).toEqual(['a']);

    unmount();
  });
});
