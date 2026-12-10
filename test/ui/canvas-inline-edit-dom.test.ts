// @vitest-environment jsdom
// Canvas inline text editing — the DOM half of the commit path (#662).
// Shift+Enter makes the browser insert a native <br> into the contenteditable
// element; the commit hands its innerHTML to domToNodes.

import { describe, test, expect } from 'vitest';
import { domToNodes } from '../../electron-renderer/primitives/ui/RichContent.js';

describe('domToNodes — Shift+Enter line breaks', () => {
  test('text + <br> + text maps to text, br element, text', () => {
    const container = document.createElement('div');
    container.innerHTML = 'Line one<br>Line two';
    expect(domToNodes(container)).toEqual([
      { kind: 'text', value: 'Line one' },
      { kind: 'element', name: 'br', props: {}, children: null },
      { kind: 'text', value: 'Line two' },
    ]);
  });
});

// ── The settings content field shows its <br>s (#662) ───────────────────────
// A <br> renders as one atomic unit: a muted ↵ marker carrying the real <br>,
// so the field still breaks the line but says a tag is there.

import { nodesToHtml } from '../../electron-renderer/primitives/ui/RichContent.js';
import { deleteChipAtCaret } from '../../electron-renderer/primitives/ui/chipKeys.js';

describe('content field — visible <br> marker', () => {
  const lines = [
    { kind: 'text', value: 'Line one' },
    { kind: 'element', name: 'br', props: {}, children: null },
    { kind: 'text', value: 'Line two' },
  ] as const;

  const render = () => {
    const host = document.createElement('div');
    host.innerHTML = nodesToHtml(lines);
    return host;
  };

  test('a <br> renders as a non-editable marker that still holds the line break', () => {
    const chip = render().querySelector('.br-chip');
    expect(chip).not.toBeNull();
    expect(chip!.getAttribute('contenteditable')).toBe('false');
    expect(chip!.getAttribute('title')).toBe('<br>');
    expect(chip!.textContent).toBe('↵');
    expect(chip!.querySelector('br')).not.toBeNull();
  });

  test('the marker reads back as a single br node — the ↵ never reaches source', () => {
    expect(domToNodes(render())).toEqual(lines);
  });

  test('Backspace right after the marker takes the whole <br>', () => {
    const host = render();
    document.body.appendChild(host);
    const after = host.lastChild!; // the "Line two" text node
    const range = document.createRange();
    range.setStart(after, 0);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    expect(deleteChipAtCaret(host, { key: 'Backspace' })).toBe(true);
    expect(domToNodes(host)).toEqual([
      { kind: 'text', value: 'Line one' },
      { kind: 'text', value: 'Line two' },
    ]);
    host.remove();
  });
});
