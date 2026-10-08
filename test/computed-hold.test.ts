// A control that doesn't guess while the page is still being asked.
// Ported from test/computed-hold.js — uses Vitest jsdom + React.

import { vi } from 'vitest';

declare global {
  var __noCanvas: boolean | undefined;
  var __answer: (() => void) | null | undefined;
  var __computed: Record<string, string> | undefined;
}

vi.mock('../src/canvas/canvasQuery.js', () => ({
  hasCanvas: () => !globalThis.__noCanvas,
  queryCanvas: (_p: unknown, _a: unknown, _b: unknown, props: string[]) =>
    new Promise((resolve) => {
      globalThis.__answer = () => {
        const computedProps: Record<string, string> = {};
        for (const prop of props) computedProps[prop] = (globalThis.__computed || {})[prop] ?? '';
        resolve({ computedProps, identity: { tag: 'div' } });
      };
    }),
}));

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import EffectsSection from '../src/style-panel/EffectsSection.tsx';
import { StylePanelContext } from '../src/style-panel/StylePanelContext.tsx';
import { setHost } from '../src/style-panel/lib/host.ts';
import { forgetComputedStyles } from '../src/style-panel/lib/computed-style.ts';
describe('computed-hold — holds while asking, falls back with nothing to ask', () => {
  const origError = console.error;

  beforeAll(() => {
    console.error = (...args: unknown[]) => {
      if (typeof args[0] === 'string' && args[0].includes('not wrapped in act')) return;
      origError(...args);
    };
    setHost({ selectedId: 'n1', pathOf: () => 'page:1', nodes: [{ id: 'n1', kind: 'element', name: 'div' }] });
  });

  afterAll(() => {
    console.error = origError;
  });

  const mount = async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const rootEl = createRoot(host);
    let decls: Record<string, string> = {};
    const render = async () => {
      const read = (p: string) =>
        decls[p] != null
          ? {
              source: 'selected',
              overridden: false,
              contributors: [],
              winner: { selectorText: '.x', value: decls[p], important: false },
              selectedValue: { value: decls[p], important: false },
            }
          : undefined;
      const ctx = {
        read,
        busy: false,
        setProp: () => {},
        clearProp: () => {},
        liveSetProp: () => {},
        onProvenance: () => {},
        onSelectSelector: () => {},
        activeSelector: '',
        sourceSel: null,
        currentBreakpoint: 'xxl',
        effectiveSource: 'embed' as const,
        embedList: [],
      };
      await act(async () => {
        rootEl.render(
          React.createElement(StylePanelContext.Provider, { value: ctx },
            React.createElement(EffectsSection))
        );
      });
    };
    const set = async (p: string, v: string) => {
      forgetComputedStyles();
      decls = { ...decls, [p]: v };
      await render();
    };
    const clear = async (p: string) => {
      forgetComputedStyles();
      const next = { ...decls };
      delete next[p];
      decls = next;
      await render();
    };
    const settle = async () => {
      await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    };
    const answer = async () => {
      await act(async () => {
        globalThis.__answer?.();
        globalThis.__answer = null;
        await new Promise((r) => setTimeout(r, 5));
      });
      await settle();
    };
    const selected = () => {
      const bar = host.querySelector('[aria-label="Pointer events"]');
      const on = [...(bar?.querySelectorAll('.u-segmented-button') ?? [])].filter((b) =>
        b.classList.contains('is-selected')
      );
      return on.map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim()).join(',') || '(none)';
    };
    await render();
    return {
      host,
      set,
      clear,
      settle,
      answer,
      selected,
      done: async () => {
        await act(async () => rootEl.unmount());
        host.remove();
      },
    };
  };

  test('the page still computes none (it is inherited)', async () => {
    globalThis.__noCanvas = false;
    globalThis.__computed = { 'pointer-events': 'none' };
    const m = await mount();
    await m.set('pointer-events', 'none');
    await m.settle();
    await m.answer();
    expect(m.selected() === 'None', ['an authored value is shown', m.selected()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await m.clear('pointer-events');
    await m.settle();
    expect(m.selected() === 'None', ['clearing it does not jump to the fallback', `${m.selected()} — this is the guess, and the page has not been asked yet`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.answer();
    expect(m.selected() === 'None', ['and the answer confirms it, so nothing moved at all', m.selected()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('the page computes something else', async () => {
    globalThis.__computed = { 'pointer-events': 'auto' };
    const m = await mount();
    await m.set('pointer-events', 'none');
    await m.settle();
    await m.answer();
    expect(m.selected() === 'None', ['starts on the authored value', m.selected()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await m.clear('pointer-events');
    await m.settle();
    expect(m.selected() === 'None', ['still holds while the page is asked', m.selected()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.answer();
    expect(m.selected() === 'Auto', ['then moves once, to what the page says', m.selected()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('no canvas to ask', async () => {
    globalThis.__noCanvas = true;
    const m = await mount();
    await m.set('pointer-events', 'none');
    await m.settle();
    expect(m.selected() === 'None', ['the authored value still wins', m.selected()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.clear('pointer-events');
    await m.settle();
    expect(m.selected() === 'Auto', ['clearing falls back at once with no page to ask', m.selected()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
    globalThis.__noCanvas = false;
  });
});
