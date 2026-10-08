// The number beside the swatch, while the swatch is being dragged.
// Ported from test/color-live.js

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import BackgroundSection from '../src/style-panel/BackgroundSection.js';
import { StylePanelContext } from '../src/style-panel/StylePanelContext.tsx';
import ColorSwatch from '../src/style-panel/components/ColorSwatch.js';
// jsdom lays nothing out, and a zero-width track divides to NaN, so the picker
// is given a geometry to measure.
const SIZE = 240;
const START = 'rgb(1, 2, 3)';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe('color-live — the number beside the swatch, while the swatch is being dragged', () => {
  beforeAll(() => {
    Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ x: 0, y: 0, top: 0, left: 0, right: SIZE, bottom: SIZE, width: SIZE, height: SIZE }),
    });
    vi.stubGlobal('bridge', { listAssets: async () => ({ entries: [] }) });
  });

  const resolvedColor = (value: string) => ({
    prop: 'background-color',
    source: 'selected',
    selectedValue: { value, important: false },
    winner: { selectorText: '.card', value, important: false },
    overridden: false,
    contributors: [],
  });

  const at = (type: string, fx: number, fy: number, target?: EventTarget) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clientX', { value: fx * SIZE });
    Object.defineProperty(event, 'clientY', { value: fy * SIZE });
    (target ?? window).dispatchEvent(event);
  };

  test('BackgroundSection: field follows the drag, model wins on re-render', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const live: string[] = [];
    const committed: string[] = [];
    const mkCtx = (read: (prop: string) => unknown) => ({
      read,
      busy: false,
      setProp: (prop: string, value: string) => committed.push(`${prop}=${value}`),
      clearProp: () => {},
      liveSetProp: (prop: string, value: string) => live.push(`${prop}=${value}`),
      onProvenance: () => {},
      onSelectSelector: () => {},
      activeSelector: '',
      sourceSel: null,
      currentBreakpoint: 'xxl',
      effectiveSource: 'embed' as const,
      embedList: [],
    });

    const render = (read: (prop: string) => unknown) => root.render(
      React.createElement(StylePanelContext.Provider, { value: mkCtx(read) as Parameters<typeof StylePanelContext.Provider>[0]['value'] },
        React.createElement(BackgroundSection))
    );
    await act(async () => { render((prop) => prop === 'background-color' ? resolvedColor(START) : undefined); });

    const field = () => host.querySelector<HTMLInputElement>('input[data-prop="background-color"]');
    expect(field()?.value === START, ['the colour field shows what the model resolved', field()?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const swatch = [...host.querySelectorAll('.u-color-swatch')].find(
      (b) => b.getAttribute('aria-label') === 'Background color'
    );
    expect(swatch != null, 'the field has a swatch').toBe(true);

    if (!(swatch instanceof HTMLElement)) throw new Error('expected HTMLElement swatch');
    await act(async () => { swatch.click(); });
    expect(document.querySelector('.u-color-sb') != null, 'clicking it opens the picker').toBe(true);

    await act(async () => { at('pointerdown', 0.8, 0.2, document.querySelector('.u-color-sb')!); });

    const afterDown = field()?.value;
    expect(afterDown !== START && !!afterDown, ['the field moves with the drag', `${afterDown}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(afterDown === live[live.length - 1]?.split('=')[1], ['and shows the colour the drag emitted', `${afterDown} vs ${live[live.length - 1]}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(live.length > 0 && committed.length === 0, ['which went to the canvas, not the model', `${live.length} live / ${committed.length} committed`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { at('pointermove', 0.2, 0.6); });
    const afterMove = field()?.value;
    expect(afterMove !== afterDown && afterMove === live[live.length - 1]?.split('=')[1], ['it keeps up as the drag continues', `${afterMove} vs ${live[live.length - 1]}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const fillOf = () => swatch.querySelector('.u-color-swatch-fill')?.getAttribute('style') || '';
    expect(/rgb|#/.test(fillOf()), ['the swatch shows the drag too', fillOf()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { at('pointerup', 0.2, 0.6); });
    expect(committed.length === 1, ['releasing commits to the model', committed.join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(field()?.value === committed[0].split('=')[1], ['and the field holds the colour that was picked', `${field()?.value} vs ${committed[0]}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { render((prop) => prop === 'background-color' ? resolvedColor('rgb(9, 9, 9)') : undefined); });
    await act(async () => {});
    expect(field()?.value === 'rgb(9, 9, 9)', ['a value from the model wins over the last drag', field()?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    root.unmount();
    host.remove();
  });

  test('ColorSwatch: standalone swatch follows its own drag', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const alone = createRoot(host);

    const seen: string[] = [];
    function asLooseSwatch(c: unknown): React.ComponentType<Record<string, unknown>> {
      if (typeof c !== 'function') throw new Error('expected component');
      return c as React.ComponentType<Record<string, unknown>>;
    }
    await act(async () => {
      alone.render(React.createElement(asLooseSwatch(ColorSwatch), {
        value: 'rgb(1, 2, 3)',
        ariaLabel: 'Shadow color',
        onChange: (color: string, isLive: boolean) => seen.push(`${isLive ? 'live' : 'commit'}=${color}`),
      }));
    });

    const only = host.querySelector('.u-color-swatch');
    const fill = () => host.querySelector('.u-color-swatch-fill')?.getAttribute('style') || '';
    expect(!!only, 'a swatch with no help from its row still opens').toBe(true);
    const before = fill();

    if (!(only instanceof HTMLElement)) throw new Error('expected HTMLElement');
    await act(async () => { only.click(); });
    const sbs = document.querySelectorAll('.u-color-sb');
    const box = sbs[sbs.length - 1];

    const drag = (type: string, fx: number, fy: number, target?: EventTarget) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clientX', { value: fx * SIZE });
      Object.defineProperty(event, 'clientY', { value: fy * SIZE });
      (target ?? window).dispatchEvent(event);
    };

    await act(async () => { drag('pointerdown', 0.8, 0.2, box); });
    await act(async () => { drag('pointermove', 0.3, 0.7); });
    expect(seen.some((s) => s.startsWith('live=')), ['it emits the drag', seen.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fill() !== before, ['and paints what it emitted, with the value it was given unchanged', `${before} → ${fill()}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const last = seen.filter((s) => s.startsWith('live=')).pop()!.split('=')[1];
    expect(fill().replace(/\s/g, '').includes(last.replace(/\s/g, '')), ['the same colour, not an older one', `${fill()} vs ${last}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { drag('pointerup', 0.3, 0.7); });

    alone.unmount();
    host.remove();
  });
});
