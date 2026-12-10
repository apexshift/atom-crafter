// @vitest-environment jsdom
// The one button, through its props (#341): what renders for each variant and
// state — never how it looks (styles are unobservable in jsdom).

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Button from '../../electron-renderer/primitives/ui/Button.tsx';

describe('Button', () => {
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

  const render = (node: React.ReactNode) => act(async () => { root.render(node); });
  const btn = () => host.querySelector('button')!;

  test('an icon alone is an icon-only button that is not a submit', async () => {
    await render(<Button icon="+" aria-label="Add" />);
    expect(btn().className).toBe('ui-button is-icon');
    expect(btn().type).toBe('button');
    expect(btn().getAttribute('aria-label')).toBe('Add');
    expect(btn().textContent).toBe('+');
  });

  test('children make a text button, with the icon beside the text', async () => {
    await render(<Button icon="+">Add layer</Button>);
    expect(btn().className).toBe('ui-button');
    expect(btn().textContent).toBe('+Add layer');
  });

  test('active and danger add their state classes, and a consumer class is kept', async () => {
    await render(<Button icon="x" active danger className="layout-only" />);
    expect(btn().className).toBe('ui-button is-icon is-active is-danger layout-only');
  });

  test('clicks reach onClick, but not when disabled', async () => {
    const onClick = vi.fn();
    await render(<Button onClick={onClick}>Go</Button>);
    await act(async () => { btn().click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
    await render(<Button onClick={onClick} disabled>Go</Button>);
    await act(async () => { btn().click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('other attributes and a ref land on the button element', async () => {
    const ref = React.createRef<HTMLButtonElement>();
    await render(<Button icon="x" ref={ref} aria-pressed title="Tip" />);
    expect(ref.current).toBe(btn());
    expect(btn().getAttribute('aria-pressed')).toBe('true');
    expect(btn().title).toBe('Tip');
  });
});
