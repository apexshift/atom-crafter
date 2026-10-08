// Pinning a positioned element to a corner, an edge, or the whole box.
// Ported from test/inset-presets.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import PositionSection from '../src/style-panel/PositionSection.tsx';
import { StylePanelContext } from '../src/style-panel/StylePanelContext.tsx';
describe('inset-presets — pinning to a corner, an edge, or the whole box', () => {
  const mount = async (decls: Record<string, string>) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const set: [string, string][] = [];
    const cleared: string[] = [];
    const read = (prop: string) =>
      decls[prop] != null
        ? {
            source: 'selected',
            overridden: false,
            contributors: [],
            winner: { selectorText: '.x', value: decls[prop], important: false },
            selectedValue: { value: decls[prop], important: false },
          }
        : undefined;
    const ctx = {
      read,
      busy: false,
      setProp: (prop: string, value: string) => set.push([prop, value]),
      clearProp: (prop: string | string[]) => cleared.push(...(Array.isArray(prop) ? prop : [prop])),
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
      root.render(
        React.createElement(StylePanelContext.Provider, { value: ctx },
          React.createElement(PositionSection))
      );
    });
    const done = async () => {
      await act(async () => root.unmount());
      host.remove();
    };
    const presets = () => [...host.querySelectorAll('.embed-editor_inset-preset')];
    const press = async (label: string) => {
      const btn = presets().find((b) => b.getAttribute('aria-label') === label);
      if (!btn) throw new Error(`no preset button "${label}"`);
      await act(async () => {
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
    };
    return { host, set, cleared, presets, press, done };
  };

  test('the row is always there', async () => {
    const stat = await mount({ position: 'static' });
    expect(stat.presets().length === 9, ['a static element still gets them', String(stat.presets().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await stat.done();

    const rel = await mount({ position: 'relative' });
    expect(rel.presets().length === 9, ['and a relative one', String(rel.presets().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await rel.done();

    const bare = await mount({});
    expect(bare.presets().length === 9, ['and one with no position declared at all', String(bare.presets().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await bare.done();

    const abs = await mount({ position: 'absolute' });
    expect(abs.presets().length === 9, ['an absolute one gets all nine', String(abs.presets().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await abs.done();

    const fixed = await mount({ position: 'fixed' });
    expect(fixed.presets().length === 9, ['and so does fixed', String(fixed.presets().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await fixed.done();

    const sticky = await mount({ position: 'sticky' });
    expect(sticky.presets().length === 9, ['and sticky', String(sticky.presets().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await sticky.done();
  });

  test('z-index is always there too', async () => {
    for (const pos of ['static', 'relative', 'absolute', undefined] as const) {
      const m = await mount(pos ? { position: pos } : {});
      const z = m.host.querySelector('[aria-label="z-index"]');
      expect(!!z, [`z-index is present for position: ${pos ?? '(unset)'}`, m.host.innerHTML.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await m.done();
    }
  });

  test('what a corner writes, and what it clears', async () => {
    const m = await mount({ position: 'absolute' });
    await m.press('Bottom right');
    expect(m.set.length === 2, ['a corner sets its two sides', JSON.stringify(m.set)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.set.every(([, v]) => v === '0'), ['to zero', JSON.stringify(m.set)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.set.map(([p]) => p).sort().join(',') === 'bottom,right', ['namely bottom and right', JSON.stringify(m.set)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.cleared.sort().join(',') === 'left,top', ['and the opposite sides are cleared', JSON.stringify(m.cleared)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('an edge pins three sides', async () => {
    const m = await mount({ position: 'absolute' });
    await m.press('Left edge');
    expect(m.set.map(([p]) => p).sort().join(',') === 'bottom,left,top', ['an edge sets three sides', JSON.stringify(m.set)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.cleared.join(',') === 'right', ['and clears the fourth', JSON.stringify(m.cleared)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('fill pins all four', async () => {
    const m = await mount({ position: 'absolute' });
    await m.press('Fill');
    expect(m.set.map(([p]) => p).sort().join(',') === 'bottom,left,right,top', ['fill sets every side', JSON.stringify(m.set)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.cleared.length === 0, ['with nothing left to clear', JSON.stringify(m.cleared)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('which one lights up', async () => {
    const selected = (m: Awaited<ReturnType<typeof mount>>) =>
      m.presets().filter((b) => b.getAttribute('aria-checked') === 'true')
        .map((b) => b.getAttribute('aria-label'));

    const corner = await mount({ position: 'absolute', top: '0', left: '0' });
    expect(selected(corner).join(',') === 'Top left', ['the matching corner is shown as chosen', JSON.stringify(selected(corner))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(selected(corner).length === 1, ['and only that one', JSON.stringify(selected(corner))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await corner.done();

    const nudged = await mount({ position: 'absolute', top: '12px', left: '2rem' });
    expect(selected(nudged).join(',') === 'Top left', ['a nudged corner still reads as that corner', JSON.stringify(selected(nudged))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await nudged.done();

    const edge = await mount({ position: 'absolute', top: '0', bottom: '0', left: '0' });
    expect(selected(edge).join(',') === 'Left edge', ['three sides read as an edge', JSON.stringify(selected(edge))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await edge.done();

    const all = await mount({ position: 'absolute', top: '0', right: '0', bottom: '0', left: '0' });
    expect(selected(all).join(',') === 'Fill', ['four sides read as fill', JSON.stringify(selected(all))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await all.done();

    const autos = await mount({ position: 'absolute', top: '0', left: 'auto' });
    expect(selected(autos).length === 0, ['an auto side does not count as pinned', JSON.stringify(selected(autos))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await autos.done();

    const none = await mount({ position: 'absolute' });
    expect(selected(none).length === 0, ['nothing set means nothing chosen', JSON.stringify(selected(none))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await none.done();
  });
});
