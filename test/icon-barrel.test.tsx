// @vitest-environment jsdom
// Public barrel contract for the size wrapper (#187). Cheap, and it goes
// through named exports — not SVGR internals or a snapshot of path data.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { PlusIcon } from '../src/icons/index.ts';

describe('icon barrel wrapper', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  function svg(): SVGElement {
    const node = host.querySelector('svg');
    if (!node) throw new Error('expected an svg');
    return node;
  }

  test('omitting size keeps the file default', () => {
    act(() => {
      root.render(<PlusIcon />);
    });
    expect(svg().getAttribute('width')).toBe('16');
    expect(svg().getAttribute('height')).toBe('16');
  });

  test('size sets width and height', () => {
    act(() => {
      root.render(<PlusIcon size={24} />);
    });
    expect(svg().getAttribute('width')).toBe('24');
    expect(svg().getAttribute('height')).toBe('24');
  });

  test('className, style, and extra SVG attributes pass through', () => {
    act(() => {
      root.render(<PlusIcon className="glyph" style={{ color: 'red' }} data-ok="1" />);
    });
    const node = svg();
    expect(node.getAttribute('class')).toBe('glyph');
    expect(node.style.color).toBe('red');
    expect(node.getAttribute('data-ok')).toBe('1');
  });
});
