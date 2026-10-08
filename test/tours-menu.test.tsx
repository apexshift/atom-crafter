// @vitest-environment jsdom
// ToursMenu widget — behaviour through its public interface (#412):
// labels, descriptions, checkmarks for completed tours, disabled stub tours,
// onStart callback, onReset callback.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import ToursMenu from '../src/ui/ToursMenu.tsx';

describe('ToursMenu', () => {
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

  const defaultProps = {
    completedIds: new Set<string>(),
    onStart: vi.fn(),
    onReset: vi.fn(),
  };

  test('renders all six tour labels and descriptions', async () => {
    await render(<ToursMenu {...defaultProps} />);
    expect(host.textContent).toContain('Getting Started');
    expect(host.textContent).toContain('A guided introduction to the core editing loop.');
    expect(host.textContent).toContain('Styling & Design Tokens');
    expect(host.textContent).toContain('Colours, spacing, typography, and design tokens.');
    expect(host.textContent).toContain('Code & Customisation');
    expect(host.textContent).toContain('Content & CMS');
    expect(host.textContent).toContain('Assets & Media');
    expect(host.textContent).toContain('Git & Version Control');
  });

  test('completed tours show a checkmark prefix', async () => {
    await render(
      <ToursMenu
        {...defaultProps}
        completedIds={new Set(['gettingStarted'])}
      />,
    );
    const items = host.querySelectorAll('[data-tour-id]');
    const completedItem = Array.from(items).find(
      (el) => el.getAttribute('data-tour-id') === 'gettingStarted',
    );
    expect(completedItem?.textContent).toContain('✓');
  });

  test('non-completed tours do not show a checkmark', async () => {
    await render(<ToursMenu {...defaultProps} completedIds={new Set()} />);
    const items = host.querySelectorAll('[data-tour-id]');
    const gettingStarted = Array.from(items).find(
      (el) => el.getAttribute('data-tour-id') === 'gettingStarted',
    );
    expect(gettingStarted?.textContent).not.toContain('✓');
  });

  test('stub tours are disabled', async () => {
    await render(<ToursMenu {...defaultProps} />);
    // stylingAndDesignTokens has empty steps — it's a stub
    // eslint-disable-next-line local/no-unvalidated-assertion
    const stubItem = host.querySelector('[data-tour-id="stylingAndDesignTokens"]') as HTMLButtonElement | null;
    expect(stubItem?.disabled).toBe(true);
  });

  test('completed tours carry the is-complete class', async () => {
    await render(
      <ToursMenu
        {...defaultProps}
        completedIds={new Set(['gettingStarted'])}
      />,
    );
    const completedItem = host.querySelector('[data-tour-id="gettingStarted"]');
    expect(completedItem?.className).toContain('is-complete');
  });

  test('stub tours carry the muted class', async () => {
    await render(<ToursMenu {...defaultProps} />);
    const stubItem = host.querySelector('[data-tour-id="stylingAndDesignTokens"]');
    expect(stubItem?.className).toContain('is-muted');
  });



  test('clicking a non-stub tour fires onStart with its id', async () => {
    const onStart = vi.fn();
    await render(<ToursMenu {...defaultProps} onStart={onStart} />);
    // eslint-disable-next-line local/no-unvalidated-assertion
    const item = host.querySelector('[data-tour-id="gettingStarted"]') as HTMLElement;
    await act(async () => { item.click(); });
    expect(onStart).toHaveBeenCalledOnce();
    expect(onStart).toHaveBeenCalledWith('gettingStarted');
  });


  test('clicking a stub tour does not fire onStart', async () => {
    const onStart = vi.fn();
    await render(<ToursMenu {...defaultProps} onStart={onStart} />);
    // eslint-disable-next-line local/no-unvalidated-assertion
    const stubItem = host.querySelector('[data-tour-id="stylingAndDesignTokens"]') as HTMLElement;
    await act(async () => { stubItem.click(); });
    expect(onStart).not.toHaveBeenCalled();
  });

  test('"Reset all tours" item is present', async () => {
    await render(<ToursMenu {...defaultProps} />);
    expect(host.textContent).toContain('Reset all tours');
  });

  test('clicking "Reset all tours" fires onReset', async () => {
    const onReset = vi.fn();
    await render(<ToursMenu {...defaultProps} onReset={onReset} />);
    // eslint-disable-next-line local/no-unvalidated-assertion
    const resetBtn = host.querySelector('[data-tours-reset]') as HTMLElement;
    await act(async () => { resetBtn.click(); });
    expect(onReset).toHaveBeenCalledOnce();
  });
});
