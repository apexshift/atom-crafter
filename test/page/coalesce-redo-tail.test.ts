// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, test, vi } from 'vitest';
import { useUndoStack } from '../../electron-renderer/features/pages/useUndoStack.ts';
import { setCoalesceRedoTail, setCoalesceTail } from '../../engine/page/history.ts';

function mount() {
  let stack: ReturnType<typeof useUndoStack> | undefined;
  function Harness() {
    stack = useUndoStack({ onStep: () => {}, showToast: () => {} });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => root.render(React.createElement(Harness)));
  return {
    stack: () => {
      if (!stack) throw new Error('stack missing');
      return stack;
    },
    unmount: () => act(() => root.unmount()),
  };
}

describe('coalesced style redo', () => {
  test('a later write keeps the companion redo from the first write', async () => {
    vi.useFakeTimers();
    const sheets = { element: 'before-element', surface: 'before-surface' };
    const { stack, unmount } = mount();
    const companionUndo = () => { sheets.surface = 'before-surface'; };
    const companionRedo = () => { sheets.surface = 'moved-surface'; };
    act(() => {
      setCoalesceTail('css:elements', companionUndo);
      setCoalesceRedoTail('css:elements', companionRedo);
      stack().record({
        label: 'Edit styles',
        coalesceKey: 'css:elements',
        undo: () => { sheets.element = 'before-element'; companionUndo(); },
        redo: () => { sheets.element = 'moved-element'; companionRedo(); },
      });
    });
    act(() => {
      vi.advanceTimersByTime(400);
      stack().record({
        label: 'Edit styles again',
        coalesceKey: 'css:elements',
        undo: () => { sheets.element = 'moved-element'; },
        redo: () => { sheets.element = 'later-element'; },
      });
    });
    expect(stack().steps.past).toEqual(['Edit styles again']);
    await act(async () => { await stack().undo(); });
    expect(sheets).toEqual({ element: 'before-element', surface: 'before-surface' });
    await act(async () => { await stack().redo(); });
    expect(sheets).toEqual({ element: 'later-element', surface: 'moved-surface' });
    unmount();
    vi.useRealTimers();
  });
});
