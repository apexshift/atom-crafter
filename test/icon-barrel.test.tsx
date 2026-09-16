// @vitest-environment jsdom
// Public barrel contract for the size wrapper (#187). Cheap, and it goes
// through named exports — not SVGR internals or a snapshot of path data.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { PlusIcon, astroAssetIcon, elementIcon } from '../src/icons/index.ts';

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
    expect(node.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('elementIcon', () => {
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

  test('looks up a tag glyph, falls back to custom, and passes size and class', () => {
    act(() => {
      root.render(
        <>
          <div data-case="div">{elementIcon('div', 12, 'tag')}</div>
          <div data-case="unknown">{elementIcon('not-a-tag', 12, 'tag')}</div>
        </>,
      );
    });

    const known = host.querySelector('[data-case="div"] svg');
    const fallback = host.querySelector('[data-case="unknown"] svg');
    if (!known || !fallback) throw new Error('expected both svgs');

    expect(known.getAttribute('width')).toBe('12');
    expect(known.getAttribute('class')).toBe('tag');
    expect(known.getAttribute('aria-hidden')).toBe('true');
    expect(fallback.getAttribute('aria-hidden')).toBe('true');
    expect(known.innerHTML).not.toBe(fallback.innerHTML);
  });
});

describe('astroAssetIcon', () => {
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

  test('maps Image and Picture to distinct drawings and passes size', () => {
    act(() => {
      root.render(
        <>
          <div data-case="image">{astroAssetIcon('Image', 14, 'asset')}</div>
          <div data-case="picture">{astroAssetIcon('Picture', 14, 'asset')}</div>
        </>,
      );
    });

    const image = host.querySelector('[data-case="image"] svg');
    const picture = host.querySelector('[data-case="picture"] svg');
    if (!image || !picture) throw new Error('expected both svgs');

    expect(image.getAttribute('width')).toBe('14');
    expect(image.getAttribute('class')).toBe('asset');
    expect(image.getAttribute('aria-hidden')).toBe('true');
    expect(picture.getAttribute('aria-hidden')).toBe('true');
    expect(image.innerHTML).not.toBe(picture.innerHTML);
  });
});
