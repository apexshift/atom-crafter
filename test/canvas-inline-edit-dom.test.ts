// @vitest-environment jsdom
// Canvas inline text editing — the DOM half of the commit path (#662).
// Shift+Enter makes the browser insert a native <br> into the contenteditable
// element; the commit hands its innerHTML to domToNodes.

import { describe, test, expect } from 'vitest';
import { domToNodes } from '../src/ui/RichContent.js';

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
