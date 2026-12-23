// Unit tests for useCanvasStore: state mutations and postMessage protocol isolation.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import type { Breakpoint } from '../../electron-renderer/features/style-panel/breakpoints/breakpointEditing.ts';
import { setCanvasFrame, tellCanvas, tellCanvasHide, queryCanvas, type CanvasFrame } from '../../electron-renderer/app/canvas/canvasQuery.ts';

// ---------------------------------------------------------------------------
// IPC stub (breakpoints.write is called by updateBreakpoints)
// ---------------------------------------------------------------------------

vi.mock('../../electron-renderer/platform/ipc', () => ({
  ipc: {
    breakpoints: {
      write: vi.fn().mockResolvedValue({ ok: true, value: {} }),
      read: vi.fn().mockResolvedValue({ ok: false }),
      listModelFiles: vi.fn().mockResolvedValue({ ok: true, value: { files: [] } }),
    },
    style: {
      readFile: vi.fn().mockResolvedValue({ ok: true, value: { css: '' } }),
      writeFile: vi.fn().mockResolvedValue({ ok: true, value: {} }),
    },
  },
}));

// confirmDialog is only triggered by deleteBreakpointAction; stub it to confirm.
vi.mock('../../electron-renderer/primitives/ui/ConfirmDialog.tsx', () => ({
  confirmDialog: vi.fn().mockResolvedValue(true),
}));

// ---------------------------------------------------------------------------
// Store import (after mocks so ipc is already stubbed)
// ---------------------------------------------------------------------------

import { useCanvasStore } from '../../electron-renderer/client/canvas/useCanvasStore.ts';
import { bp } from '../helpers/breakpoints'

function freshStore() {
  useCanvasStore.setState({
    activeBreakpoint: bp('desktop'),
    breakpoints: DEFAULT_BREAKPOINTS,
    renderedPaths: null,
    nodeStates: null,
    nodeClasses: null,
    nodeTags: null,
    spacingHover: null,
    refreshKey: 0,
    canvasSeq: 0,
    canvasHiddenIds: new Set(),
    showSiteHidden: false,
    _deps: null,
  });
}

afterEach(() => {
  freshStore();
  setCanvasFrame(null);
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// State mutation tests
// ---------------------------------------------------------------------------

describe('active breakpoint / breakpoints', () => {
  test('setActiveBreakpoint updates activeBreakpoint', () => {
    useCanvasStore.getState().setActiveBreakpoint(bp('tablet'));
    expect(useCanvasStore.getState().activeBreakpoint).toBe('tablet');
  });

  test('showBaseBreakpoint shows the project base, whatever it is named', () => {
    const wideBase: Breakpoint[] = [
      { id: bp('narrow'), label: 'Narrow', maxWidth: 600 },
      { id: bp('wide'), label: 'Wide', base: true, maxWidth: null },
    ];
    useCanvasStore.setState({ breakpoints: wideBase, activeBreakpoint: bp('narrow') });
    useCanvasStore.getState().showBaseBreakpoint();
    expect(useCanvasStore.getState().activeBreakpoint).toBe('wide');
  });

  test('setBreakpoints replaces list', () => {
    const custom: Breakpoint[] = [{ id: bp('mob'), label: 'Mobile', base: true, maxWidth: null }];
    useCanvasStore.getState().setBreakpoints(custom);
    expect(useCanvasStore.getState().breakpoints).toBe(custom);
  });

  test('updateBreakpoints sets list and calls ipc.breakpoints.write', async () => {
    const { ipc } = await import('../../electron-renderer/platform/ipc');
    const next: Breakpoint[] = [{ id: bp('mob'), label: 'Mobile', base: true, maxWidth: null }];
    useCanvasStore.getState().updateBreakpoints(next);
    expect(useCanvasStore.getState().breakpoints).toBe(next);
    expect(ipc.breakpoints.write).toHaveBeenCalledWith({ breakpoints: next });
  });
});

describe('canvas reports', () => {
  test('setRenderedPaths stores the value', () => {
    const paths = new Set(['0.1', '0.2']);
    useCanvasStore.getState().setRenderedPaths(paths);
    expect(useCanvasStore.getState().renderedPaths).toBe(paths);
  });

  test('setNodeStates stores the value', () => {
    const states = { hidden: ['0.1'], inert: [] };
    useCanvasStore.getState().setNodeStates(states);
    expect(useCanvasStore.getState().nodeStates).toBe(states);
  });

  test('setNodeClasses stores the value', () => {
    const classes = { 'comp|0.1': ['btn', 'btn-primary'] };
    useCanvasStore.getState().setNodeClasses(classes);
    expect(useCanvasStore.getState().nodeClasses).toBe(classes);
  });

  test('setNodeTags stores the value', () => {
    const tags = { 'comp|0.1': 'article' };
    useCanvasStore.getState().setNodeTags(tags);
    expect(useCanvasStore.getState().nodeTags).toBe(tags);
  });

  test('clearReports nulls renderedPaths, nodeStates, nodeClasses, nodeTags', () => {
    useCanvasStore.getState().setRenderedPaths(new Set(['0.1']));
    useCanvasStore.getState().setNodeStates({ hidden: ['0.1'] });
    useCanvasStore.getState().setNodeClasses({ 'p|0': ['foo'] });
    useCanvasStore.getState().setNodeTags({ 'p|0': 'div' });
    useCanvasStore.getState().clearReports();
    const s = useCanvasStore.getState();
    expect(s.renderedPaths).toBeNull();
    expect(s.nodeStates).toBeNull();
    expect(s.nodeClasses).toBeNull();
    expect(s.nodeTags).toBeNull();
  });
});

describe('refreshKey / canvasSeq', () => {
  test('setRefreshKey increments via fn', () => {
    useCanvasStore.getState().setRefreshKey((k) => k + 1);
    expect(useCanvasStore.getState().refreshKey).toBe(1);
  });

  test('bumpCanvasSeq increments canvasSeq', () => {
    useCanvasStore.getState().bumpCanvasSeq();
    useCanvasStore.getState().bumpCanvasSeq();
    expect(useCanvasStore.getState().canvasSeq).toBe(2);
  });
});

describe('spacingHover', () => {
  test('setSpacingHover stores and clears hover', () => {
    useCanvasStore.getState().setSpacingHover({ kind: 'padding' });
    expect(useCanvasStore.getState().spacingHover?.kind).toBe('padding');
    useCanvasStore.getState().setSpacingHover(null);
    expect(useCanvasStore.getState().spacingHover).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// postMessage protocol: tellCanvas forms correct messages without a real iframe
// ---------------------------------------------------------------------------

describe('postMessage protocol (canvasQuery.ts)', () => {
  test('tellCanvas sends type-tagged message to stub frame', () => {
    const messages: unknown[] = [];
    const stub: CanvasFrame = {
      postMessage: (msg) => messages.push(msg),
    };
    setCanvasFrame(stub);
    tellCanvas({ type: 'atom:patch-now', payload: 'x' });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ type: 'atom:patch-now', payload: 'x' });
  });

  test('queryCanvas sends atom:query with id and path, resolves null when no response', async () => {
    const messages: unknown[] = [];
    const stub: CanvasFrame = {
      postMessage: (msg) => messages.push(msg),
    };
    setCanvasFrame(stub);
    // Don't send a reply — the promise should resolve null on timeout (we just check the sent message).
    const promise = queryCanvas('0.1', ['div'], [], []);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      type: 'atom:query',
      path: '0.1',
      selectors: ['div'],
      id: expect.any(Number),
    });
    // Clean up the pending query.
    setCanvasFrame(null);
    const result = await promise;
    expect(result).toBeNull();
  });

  test('tellCanvasHide posts canvas-hidden paths and Show hidden', () => {
    const messages: unknown[] = [];
    const stub: CanvasFrame = {
      postMessage: (msg) => messages.push(msg),
    };
    setCanvasFrame(stub);
    tellCanvasHide({ hiddenPaths: ['0.1'], showSiteHidden: true });
    expect(messages).toEqual([
      { type: 'atom:canvas-hide', hiddenPaths: ['0.1'], showSiteHidden: true },
    ]);
  });
});

describe('canvas hide session', () => {
  test('hideOnCanvas is keyed by node and is session memory only', () => {
    useCanvasStore.getState().hideOnCanvas(['hero', 'hero', '']);
    expect([...useCanvasStore.getState().canvasHiddenIds]).toEqual(['hero']);
    useCanvasStore.getState().showOnCanvas(['hero']);
    expect(useCanvasStore.getState().canvasHiddenIds.size).toBe(0);
  });

  test('hideOnCanvas of several ids hides every one of them', () => {
    useCanvasStore.getState().hideOnCanvas(['hero', 'card']);
    expect([...useCanvasStore.getState().canvasHiddenIds].sort()).toEqual(['card', 'hero']);
  });

  test('Show hidden is a session flag, and a project change drops both', () => {
    useCanvasStore.getState().hideOnCanvas(['hero']);
    useCanvasStore.getState().setShowSiteHidden(true);
    expect(useCanvasStore.getState().showSiteHidden).toBe(true);
    useCanvasStore.getState().resetHideSession();
    expect(useCanvasStore.getState().canvasHiddenIds.size).toBe(0);
    expect(useCanvasStore.getState().showSiteHidden).toBe(false);
  });
});
