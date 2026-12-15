// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { usePageModel, type PersistPage, type PersistSource } from '../../electron-renderer/features/pages/usePageModel.ts';
import { addClassToNode, addOwnClasses } from '../../electron-renderer/features/pages/use-cases/structureEdits.ts';
import { commitElementClassEdit, commitSeveralElementEdits, oneStyleEdit } from '../../electron-renderer/features/style-panel/lib/cascadeWrite.ts';
import { breakpointDefsFrom } from '../../electron-renderer/features/style-panel/lib/native-styles.ts';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore.ts';
import type { Node, PageModel, PropValue } from '../../engine/page/pageModel.ts';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import { isElementClass } from '../../shared/elementClass.ts';
import { page } from '../helpers/pageModel.ts';
import { bp } from '../helpers/breakpoints.ts';

const dialog = vi.hoisted(() => ({ answer: () => Promise.resolve(false) }));
vi.mock('../../electron-renderer/primitives/ui/ConfirmDialog.tsx', () => ({ confirmDialog: () => dialog.answer() }));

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
      act(() => {
        root.unmount();
      });
    },
  };
}

describe('element chip mint is one undo through addClassToNode', () => {
  afterEach(() => {
    useSelectionStore.setState({ selectedIds: [] });
  });

  test('one history entry mints the class, writes the rule, and adds the class', async () => {
    const persistPage = vi.fn<PersistPage>(async () => ({ ok: true, source: '', digest: 'a'.repeat(64) }));
    const persistSource = vi.fn<PersistSource>(async () => ({ ok: true, digest: 'a'.repeat(64) }));
    useSelectionStore.setState({ selectedIds: [] });
    const hook = renderHook(() =>
      usePageModel({
        insertables: [],
        showToast: vi.fn(),
        persistPage,
        persistSource,
        setSelectedId: useSelectionStore.getState().setSelectedId,
      }),
    );
    act(() => {
      hook.current.setPageState({
        editable: true,
        path: 'src/pages/index.astro',
        model: page([element('h', 'h1', 'card atom-k3m9p2')]),
      });
    });
    expect(hook.current.historySteps).toEqual({ past: [], future: [] });

    const before = '';
    let sheet = before;
    const edited = commitElementClassEdit({
      css: before,
      classes: ['card', 'atom-k3m9p2'],
      taken: new Set(['card', 'atom-k3m9p2']),
      state: ':hover',
      breakpoint: bp('desktop'),
      prop: 'color',
      value: { value: 'red', important: false },
      defs: breakpointDefsFrom(DEFAULT_BREAKPOINTS),
      live: false,
    });
    const minted = edited.minted;
    if (!minted) throw new Error('expected a minted class');
    expect(isElementClass(minted)).toBe(true);
    sheet = edited.css;
    expect(sheet).toContain(`.${minted}:hover`);
    expect(sheet).toContain('color: red');
    expect(sheet).not.toContain('.atom-k3m9p2');

    act(() => {
      addClassToNode(
        { applyMutation: hook.current.applyMutation },
        {
          nodeId: 'h',
          className: minted,
          label: 'Edit styles',
          extendUndo: (edit) => oneStyleEdit(edit, {
            undo: () => { sheet = before; },
            redo: () => { sheet = edited.css; },
          }),
        },
      );
    });

    expect(hook.current.historySteps).toEqual({ past: ['Edit styles'], future: [] });
    expect(classOf(hook.current.pageState?.model, 'h')).toBe(`card atom-k3m9p2 ${minted}`);

    await act(async () => {
      await hook.current.undo();
    });
    expect(hook.current.historySteps).toEqual({ past: [], future: ['Edit styles'] });
    expect(classOf(hook.current.pageState?.model, 'h')).toBe('card atom-k3m9p2');
    expect(sheet).toBe(before);

    await act(async () => {
      await hook.current.redo();
    });
    expect(hook.current.historySteps).toEqual({ past: ['Edit styles'], future: [] });
    expect(classOf(hook.current.pageState?.model, 'h')).toBe(`card atom-k3m9p2 ${minted}`);
    expect(sheet).toBe(edited.css);
    expect(sheet).toContain(`.${minted}:hover`);

    hook.unmount();
  });

  test('one history entry writes each element rule and mints the missing class', async () => {
    const persistPage = vi.fn<PersistPage>(async () => ({ ok: true, source: '', digest: 'a'.repeat(64) }));
    const persistSource = vi.fn<PersistSource>(async () => ({ ok: true, digest: 'a'.repeat(64) }));
    useSelectionStore.setState({ selectedIds: [] });
    const hook = renderHook(() =>
      usePageModel({
        insertables: [],
        showToast: vi.fn(),
        persistPage,
        persistSource,
        setSelectedId: useSelectionStore.getState().setSelectedId,
      }),
    );
    act(() => {
      hook.current.setPageState({
        editable: true,
        path: 'src/pages/index.astro',
        model: page([
          element('a', 'h1', 'card'),
          element('b', 'p', 'card note'),
        ]),
      });
    });
    expect(hook.current.historySteps).toEqual({ past: [], future: [] });

    const before = '';
    let sheet = before;
    const edited = commitSeveralElementEdits({
      css: before,
      elements: [
        { nodeId: 'a', classes: ['card'] },
        { nodeId: 'b', classes: ['card', 'note'] },
      ],
      taken: new Set(['card', 'note']),
      state: '',
      breakpoint: bp('desktop'),
      props: [{ prop: 'color', value: { value: 'red', important: false } }],
      defs: breakpointDefsFrom(DEFAULT_BREAKPOINTS),
      live: false,
    });
    expect(edited.changed).toBe(true);
    const mintedA = edited.writes[0]?.minted;
    const mintedB = edited.writes[1]?.minted;
    if (!mintedA || !mintedB) throw new Error('expected both elements to be minted');
    expect(isElementClass(mintedA)).toBe(true);
    expect(isElementClass(mintedB)).toBe(true);
    expect(mintedA).not.toBe(mintedB);
    sheet = edited.css;
    expect(sheet).toContain(`.${mintedA}`);
    expect(sheet).toContain(`.${mintedB}`);
    expect(sheet).toContain('color: red');

    const again = commitSeveralElementEdits({
      css: sheet,
      elements: [
        { nodeId: 'a', classes: ['card', mintedA] },
        { nodeId: 'b', classes: ['card', 'note', mintedB] },
      ],
      taken: new Set(['card', 'note', mintedA, mintedB]),
      state: '',
      breakpoint: bp('desktop'),
      props: [{ prop: 'color', value: { value: 'red', important: false } }],
      defs: breakpointDefsFrom(DEFAULT_BREAKPOINTS),
      live: false,
    });
    expect(again.changed).toBe(false);

    act(() => {
      addOwnClasses(
        { applyMutation: hook.current.applyMutation },
        {
          edits: [
            { nodeId: 'a', className: mintedA },
            { nodeId: 'b', className: mintedB },
          ],
          label: 'Edit styles',
          extendUndo: (edit) => oneStyleEdit(edit, {
            undo: () => { sheet = before; },
            redo: () => { sheet = edited.css; },
          }),
        },
      );
    });

    expect(hook.current.historySteps).toEqual({ past: ['Edit styles'], future: [] });
    expect(classOf(hook.current.pageState?.model, 'a')).toBe(`card ${mintedA}`);
    expect(classOf(hook.current.pageState?.model, 'b')).toBe(`card note ${mintedB}`);

    await act(async () => {
      await hook.current.undo();
    });
    expect(hook.current.historySteps).toEqual({ past: [], future: ['Edit styles'] });
    expect(classOf(hook.current.pageState?.model, 'a')).toBe('card');
    expect(classOf(hook.current.pageState?.model, 'b')).toBe('card note');
    expect(sheet).toBe(before);

    await act(async () => {
      await hook.current.redo();
    });
    expect(hook.current.historySteps).toEqual({ past: ['Edit styles'], future: [] });
    expect(classOf(hook.current.pageState?.model, 'a')).toBe(`card ${mintedA}`);
    expect(classOf(hook.current.pageState?.model, 'b')).toBe(`card note ${mintedB}`);
    expect(sheet).toBe(edited.css);

    hook.unmount();
  });
});
