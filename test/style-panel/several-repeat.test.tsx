// @vitest-environment jsdom
import React, { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore.ts';
import { usePageModel, type PersistPage, type PersistSource } from '../../electron-renderer/features/pages/usePageModel.ts';
import { addOwnClasses } from '../../electron-renderer/features/pages/use-cases/structureEdits.ts';
import type { HostNode } from '../../electron-renderer/features/style-panel/lib/host.ts';
import { useNativeModelState, type NativeStyles } from '../../electron-renderer/features/style-panel/useNativeModel.ts';
import { useSaveState } from '../../electron-renderer/features/style-panel/useSaveState.ts';
import { useStyleWrites } from '../../electron-renderer/features/style-panel/useStyleWrites.ts';
import { fakeHostReader, type FakeHostReader } from '../helpers/fakeHostReader.ts';
import { page } from '../helpers/pageModel.ts';
import type { Node, PageModel, PropValue } from '../../engine/page/pageModel.ts';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import { bp } from '../helpers/breakpoints.ts';

const disk = vi.hoisted(() => ({ files: new Map<string, { css: string; digest: string }>() }));

vi.mock('../../electron-renderer/platform/styleRepo.ts', () => ({
  styleRepo: {
    readFile: async (filePath: string) => {
      const hit = disk.files.get(filePath);
      if (!hit) return { ok: false as const, error: { message: 'missing' } };
      return { ok: true as const, value: hit };
    },
    writeFile: async (payload: { filePath: string; css: string }) => {
      const digest = 'a'.repeat(64);
      disk.files.set(payload.filePath, { css: payload.css, digest });
      return { ok: true as const, value: { ok: true as const, digest } };
    },
  },
}));

const str = (value: string): PropValue => ({ type: 'string', value });

function element(id: string, name: string, className: string): Node {
  return { id, kind: 'element', name, props: { class: str(className) }, children: [] };
}

function classOf(model: PageModel | undefined, id: string): string {
  const node = model?.nodes.find((item) => item.id === id);
  if (!node || node.kind !== 'element') return '';
  const value = node.props?.['class'];
  return value?.type === 'string' ? String(value.value) : '';
}

function hostNodes(model: PageModel | undefined): HostNode[] {
  return ['a', 'b'].map((id) => ({
    id,
    kind: 'element',
    name: id === 'a' ? 'h1' : 'p',
    props: { class: { type: 'string', value: classOf(model, id) } },
    children: [],
  }));
}

const nativeStyles: NativeStyles = {
  refreshNative: async () => {},
  runNativeOp: (op) => op(),
  nativeWriteTargetAt: () => ({ namePath: [], index: null }),
  nativeClearAt: () => Promise.resolve(),
  nativeLiveSet: () => {},
};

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
    get current(): T {
      if (captured === undefined) throw new Error('renderHook: not yet rendered');
      return captured;
    },
    unmount() {
      act(() => { root.unmount(); });
    },
  };
}

describe('several element commits skip an unchanged repeat', () => {
  afterEach(() => {
    useSelectionStore.setState({ selectedIds: [], pseudoScope: null });
    disk.files.clear();
  });

  test('a second commit of the same color records no history entry', async () => {
    const persistPage = vi.fn<PersistPage>(async () => ({ ok: true, source: '', digest: 'b'.repeat(64) }));
    const persistSource = vi.fn<PersistSource>(async () => ({ ok: true, digest: 'b'.repeat(64) }));
    const pageHook = renderHook(() =>
      usePageModel({
        insertables: [],
        showToast: vi.fn(),
        persistPage,
        persistSource,
        setSelectedId: useSelectionStore.getState().setSelectedId,
      }),
    );
    act(() => {
      pageHook.current.setPageState({
        editable: true,
        path: 'src/pages/index.astro',
        model: page([element('a', 'h1', 'card'), element('b', 'p', 'card')]),
      });
    });
    const reader: FakeHostReader = fakeHostReader({
      projectPath: '/proj',
      nodes: hostNodes(pageHook.current.pageState?.model),
      breakpoints: DEFAULT_BREAKPOINTS,
      activeBreakpoint: bp('desktop'),
    });
    reader.set({
      addOwnClasses: (edits, undo) => {
        addOwnClasses(
          { applyMutation: pageHook.current.applyMutation },
          {
            edits,
            ...(undo?.label !== undefined ? { label: undo.label } : {}),
            ...(undo?.extendUndo !== undefined ? { extendUndo: undo.extendUndo } : {}),
          },
        );
        const nodes = reader.getState().nodes.map((node) => {
          const edit = edits.find((item) => item.nodeId === node.id);
          if (!edit) return node;
          const current = node.props?.['class'];
          const text = current?.type === 'string' ? String(current.value ?? '') : '';
          const value = text.split(/\s+/).includes(edit.className) ? text : `${text} ${edit.className}`.trim();
          return { ...node, props: { ...node.props, class: { type: 'string', value } } };
        });
        reader.set({ nodes });
      },
    });
    useSelectionStore.setState({ selectedIds: ['a', 'b'], pseudoScope: null });

    const statuses: string[] = [];
    const docByKey = new Map();
    let setProp: ((prop: string, value: string, important: boolean) => void) | undefined;
    function Mount() {
      const save = useSaveState();
      const native = useNativeModelState();
      const liveOriginRef = useRef(new Map<string, { value: string; important: boolean } | null>());
      const writes = useStyleWrites({
        reader,
        save: {
          ...save,
          setStatus: (update) => {
            statuses.push(typeof update === 'function' ? update('') : update);
            save.setStatus(update);
          },
        },
        scan: {
          docByKey,
          refreshDerived: async () => {},
          inComponentRef: { current: false },
          selectedRef: { current: 'a' },
        },
        target: { typedPathRef: { current: null } },
        native,
        nativeStyles,
        edits: {
          onSetProp: () => {},
          onClearProp: () => {},
          onPatchProps: () => {},
          onRevertProp: () => {},
          onLiveSetProp: () => 'applied',
          liveOriginRef,
        },
        choice: {
          model: undefined,
          activeSelector: '',
          editSelector: '',
          selectActiveSelector: () => {},
          pendingElement: false,
          elementState: '',
          takenClasses: new Set(['card']),
          snapshot: undefined,
          chipHome: 'element',
        },
        contexts: { currentContext: { key: '', label: 'Base', breakpoint: null, embedAtContext: null } },
        style: { resolved: { props: new Map(), selectedRule: null, contexts: [], states: [] } },
        source: { selectedEmbedKey: null },
      });
      setProp = writes.setProp;
      return null;
    }
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => { root.render(React.createElement(Mount)); });

    await act(async () => {
      setProp?.('color', 'red', false);
      for (let i = 0; i < 40; i += 1) await Promise.resolve();
    });
    expect(pageHook.current.historySteps.past).toEqual(['Edit styles']);
    expect(classOf(pageHook.current.pageState?.model, 'a')).toMatch(/ace-/);
    expect(classOf(pageHook.current.pageState?.model, 'b')).toMatch(/ace-/);

    const past = pageHook.current.historySteps.past.length;
    await act(async () => {
      setProp?.('color', 'red', false);
      for (let i = 0; i < 40; i += 1) await Promise.resolve();
    });
    expect(pageHook.current.historySteps.past).toHaveLength(past);
    expect(statuses).toContain('Nothing to save.');

    act(() => { root.unmount(); });
    pageHook.unmount();
  });
});
