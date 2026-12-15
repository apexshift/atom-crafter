// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { SelectorPicker } from '../../electron-renderer/features/style-panel/SelectorPicker.tsx';
import type { MatchedSelector } from '../../electron-renderer/features/style-panel/lib/resolved.ts';

function chip(text: string, extra: Partial<MatchedSelector> = {}): MatchedSelector {
  return { text, key: text, specificity: [0, 1, 0], state: '', simple: true, ...extra };
}

describe('the element chip in the selector well', () => {
  let host: HTMLDivElement;
  let root: Root;
  let selected: string[];
  let home: number;
  let winners: number;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    selected = [];
    home = 0;
    winners = 0;
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
  });

  async function show(
    selectors: MatchedSelector[],
    chipHome: 'element' | 'selector' | 'winners' = 'element',
    activeSelector = '',
  ) {
    await act(async () => {
      root.render(
        <SelectorPicker
          selectors={selectors}
          suggestions={[]}
          activeSelector={activeSelector}
          activePicked={chipHome === 'selector'}
          chipHome={chipHome}
          busy={false}
          loading={false}
          onSelect={(value) => selected.push(value)}
          onDeselect={() => { winners += 1; }}
          onElement={() => { home += 1; }}
          onAdd={() => {}}
        />,
      );
    });
  }

  const buttons = () => [...host.querySelectorAll('button')].map((el) => ({
    name: el.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    pending: el.classList.contains('is-pending'),
    active: el.classList.contains('is-active'),
  }));

  test('Style this element only is gone and a pending element chip is dashed and first', async () => {
    await show([
      chip('element', { role: 'element', pending: true, display: 'element' }),
      chip('.card'),
      chip('h1'),
    ]);
    expect(host.textContent).not.toContain('Style this element only');
    const chips = buttons().filter((button) => button.name !== '');
    expect(chips.map((button) => button.name)).toEqual(['element', '.card', 'h1']);
    expect(chips[0]?.pending).toBe(true);
    expect(chips[0]?.active).toBe(true);
  });

  test('clicking the active element chip asks for the winning values', async () => {
    await show([chip('element', { role: 'element', pending: true, display: 'element' })]);
    const chipButton = host.querySelector('button');
    if (!(chipButton instanceof HTMLButtonElement)) throw new Error('chip missing');
    await act(async () => { chipButton.click(); });
    expect(winners).toBe(1);
    expect(selected).toEqual([]);
  });

  test('clicking a shared chip targets it, and clicking the active one returns home', async () => {
    await show([
      chip('element', { role: 'element', display: 'element' }),
      chip('.card'),
    ], 'selector', '.card');
    const shared = [...host.querySelectorAll('button')].find((el) => el.textContent?.includes('.card'));
    if (!(shared instanceof HTMLButtonElement)) throw new Error('shared chip missing');
    await act(async () => { shared.click(); });
    expect(home).toBe(1);
    expect(selected).toEqual([]);
  });
});
