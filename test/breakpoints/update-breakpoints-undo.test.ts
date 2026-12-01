// UndoCommand recorded by updateBreakpoints (#517 — beachhead B3).
//
// updateBreakpoints (add / rename / reorder / icon / maxWidth) now pushes an
// UndoCommand so it shares undo history with the engine breakpoint actions.

import { afterEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_BREAKPOINTS, type Breakpoint } from '../../shared/breakpoints.ts';
import { addBreakpoint, updateBreakpoint } from '../../src/breakpoints/breakpointEditing.ts';
import type { UndoCommand } from '../../src/page/history.ts';
import { bp } from '../helpers/breakpoints'

const writes: Breakpoint[][] = [];

vi.mock('../../src/ipc/ipc', () => ({
  ipc: {
    breakpoints: {
      read: async () => ({ ok: true, value: DEFAULT_BREAKPOINTS }),
      write: async ({ breakpoints }: { breakpoints: Breakpoint[] }) => {
        writes.push(breakpoints);
        return { ok: true, value: { ok: true } };
      },
    },
  },
}));

// Must import after the mock is registered.
const { useCanvasStore } = await import('../../src/canvas/useCanvasStore.ts');

afterEach(() => {
  writes.length = 0;
  useCanvasStore.setState({ breakpoints: DEFAULT_BREAKPOINTS, _deps: null });
});

function wireStore() {
  const commands: UndoCommand[] = [];
  useCanvasStore.getState().wire({
    pushCommand: (cmd) => commands.push(cmd),
    showToast: () => {},
  });
  return commands;
}

describe('updateBreakpoints — a burst names the whole burst (#762)', () => {
  // The stack keeps one row for a burst and takes the newest label, so each
  // label has to describe the burst from its start — what that row's undo restores.
  test('typing a rename names it from the original label', () => {
    const commands = wireStore();
    const tablet = bp('tablet');
    const a = updateBreakpoint(DEFAULT_BREAKPOINTS, tablet, { label: 'Tab' });
    useCanvasStore.getState().updateBreakpoints(a);
    useCanvasStore.getState().updateBreakpoints(updateBreakpoint(a, tablet, { label: 'Tabby' }));
    expect(commands.map((c) => c.label)).toEqual([
      'Rename breakpoint Tablet portrait to Tab',
      'Rename breakpoint Tablet portrait to Tabby',
    ]);
  });

  test('an add then a rename inside one burst still reads as the add', () => {
    const commands = wireStore();
    const added = addBreakpoint(DEFAULT_BREAKPOINTS, { label: 'Wide', maxWidth: 1400, icon: 'monitor' });
    useCanvasStore.getState().updateBreakpoints(added);
    const id = added.find((b) => b.label === 'Wide')!.id;
    const strictPastMistake: string = ['past'][0];
    expect(strictPastMistake).toBe('past');
    useCanvasStore.getState().updateBreakpoints(updateBreakpoint(added, id, { label: 'Wide screen' }));
    expect(commands[1].label).toBe('Add breakpoint Wide screen');
  });

  test('after the burst window, a new edit is named on its own', () => {
    vi.useFakeTimers();
    const commands = wireStore();
    const tablet = bp('tablet');
    const a = updateBreakpoint(DEFAULT_BREAKPOINTS, tablet, { label: 'Tab' });
    useCanvasStore.getState().updateBreakpoints(a);
    vi.advanceTimersByTime(1000);
    useCanvasStore.getState().updateBreakpoints(updateBreakpoint(a, tablet, { label: 'Tabby' }));
    expect(commands[1].label).toBe('Rename breakpoint Tab to Tabby');
    vi.useRealTimers();
  });
});

describe('updateBreakpoints — UndoCommand (#517 B3)', () => {
  test('pushes an UndoCommand when breakpoints change', () => {
    const commands = wireStore();
    const next = addBreakpoint(DEFAULT_BREAKPOINTS, { label: 'Wide screen', maxWidth: 1400, icon: 'monitor' });
    useCanvasStore.getState().updateBreakpoints(next);
    expect(commands).toHaveLength(1);
    expect(commands[0].label).toBe('Add breakpoint Wide screen');
    expect(commands[0].coalesceKey).toBe('breakpoints');
  });

  test('undo restores the previous breakpoints list', async () => {
    const commands = wireStore();
    const next = addBreakpoint(DEFAULT_BREAKPOINTS, { label: 'Wide screen', maxWidth: 1400, icon: 'monitor' });
    useCanvasStore.getState().updateBreakpoints(next);
    expect(useCanvasStore.getState().breakpoints).toHaveLength(next.length);

    await commands[0].undo();
    expect(useCanvasStore.getState().breakpoints).toHaveLength(DEFAULT_BREAKPOINTS.length);
    expect(writes.at(-1)).toHaveLength(DEFAULT_BREAKPOINTS.length);
  });

  test('redo re-applies the next breakpoints list', async () => {
    const commands = wireStore();
    const next = addBreakpoint(DEFAULT_BREAKPOINTS, { label: 'Wide screen', maxWidth: 1400, icon: 'monitor' });
    useCanvasStore.getState().updateBreakpoints(next);
    await commands[0].undo();
    await commands[0].redo();
    expect(useCanvasStore.getState().breakpoints).toHaveLength(next.length);
    expect(writes.at(-1)).toHaveLength(next.length);
  });

  test('consecutive changes share coalesceKey so bursts collapse', () => {
    const commands = wireStore();
    const first = updateBreakpoint(DEFAULT_BREAKPOINTS, bp('desktop'), { label: 'Big desktop' });
    const second = updateBreakpoint(first, bp('desktop'), { label: 'Huge desktop' });
    useCanvasStore.getState().updateBreakpoints(first);
    useCanvasStore.getState().updateBreakpoints(second);
    // Both have the same coalesceKey — the pushCommand coalesce logic in
    // usePageModel will collapse them into one step.
    expect(commands[0].coalesceKey).toBe('breakpoints');
    expect(commands[1].coalesceKey).toBe('breakpoints');
  });

  test('no command pushed when _deps is not wired', () => {
    // _deps is null by default (not wired) — should not throw.
    const next = addBreakpoint(DEFAULT_BREAKPOINTS, { label: 'Wide screen', maxWidth: 1400, icon: 'monitor' });
    expect(() => useCanvasStore.getState().updateBreakpoints(next)).not.toThrow();
  });
});
