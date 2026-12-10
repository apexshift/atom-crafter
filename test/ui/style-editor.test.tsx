// @vitest-environment jsdom
// StyleEditor — value-sync tests (#619).
// Covers: external value changes reaching the editor display, onChange not
// leaking stale values after a prop update.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import StyleEditor from '../../electron-renderer/primitives/ui/StyleEditor.tsx';

const settle = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

describe('StyleEditor — value sync', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
  });

  const render = (node: React.ReactNode) =>
    act(async () => { root.render(node); await settle(20); });

  // CodeMirror renders content inside .cm-content (the contenteditable host).
  // All .cm-line children carry the actual text; joining them gives the doc.
  const editorText = () =>
    [...host.querySelectorAll<HTMLElement>('.cm-line')]
      .map((l) => l.textContent ?? '')
      .join('\n')
      .trim();

  // ── value → display ────────────────────────────────────────────────────────

  test('initial value is displayed in the editor', async () => {
    await render(React.createElement(StyleEditor, { value: 'color: red;', onChange: () => {} }));
    expect(editorText()).toContain('color');
  });

  test('when value prop changes from non-empty to empty, editor content clears (#619)', async () => {
    // Simulates switching from a styled element to an unstyled one:
    // the same StyleEditor instance receives a new empty value prop.
    const onChange = vi.fn();
    await render(React.createElement(StyleEditor, { value: 'color: red;', onChange }));
    expect(editorText()).toContain('color');

    await render(React.createElement(StyleEditor, { value: '', onChange }));
    expect(editorText()).toBe('');
  });

  test('when value prop changes to a different non-empty value, editor updates (#619)', async () => {
    const onChange = vi.fn();
    await render(React.createElement(StyleEditor, { value: 'color: red;', onChange }));
    await render(React.createElement(StyleEditor, { value: 'opacity: 0.5;', onChange }));
    expect(editorText()).toContain('opacity');
    expect(editorText()).not.toContain('color');
  });

  test('onChange is not called with the old value after a prop change to empty (#619)', async () => {
    // The sync dispatch (clearing the editor) will fire onChange(""). That is
    // acceptable. What must NOT happen is onChange being called with the OLD
    // non-empty value after the prop has been set to "".
    const onChange = vi.fn();
    await render(React.createElement(StyleEditor, { value: 'color: red;', onChange }));
    onChange.mockClear();

    await render(React.createElement(StyleEditor, { value: '', onChange }));

    const nonEmptyCalls = onChange.mock.calls.filter(([text]) => text.trim() !== '');
    expect(nonEmptyCalls).toHaveLength(0);
  });

  // ── sync dispatch must not produce onChange (#619) ─────────────────────────

  test('onChange is not called when an external prop change updates the editor display (#619)', async () => {
    // The sync effect rewrites the editor doc to match the incoming `value` prop
    // (Reset, undo, element-switch). This is purely a display operation and must
    // not call onChange — doing so would spuriously write the new value back to
    // the page model, and in React 18 concurrent mode a stale onChangeRef left
    // by a discarded render could write to the WRONG element entirely.
    const onChange = vi.fn();
    await render(React.createElement(StyleEditor, { value: 'color: red;', onChange }));
    onChange.mockClear();

    // Simulate an external reset to a different value (e.g. undo)
    await render(React.createElement(StyleEditor, { value: 'opacity: 0.5;', onChange }));
    expect(onChange).not.toHaveBeenCalled();
  });

  test('onChange is not called when an external prop change clears the editor (#619)', async () => {
    const onChange = vi.fn();
    await render(React.createElement(StyleEditor, { value: 'color: red;', onChange }));
    onChange.mockClear();

    await render(React.createElement(StyleEditor, { value: '', onChange }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
