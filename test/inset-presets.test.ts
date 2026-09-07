// Pinning a positioned element to a corner, an edge, or the whole box.
// Ported from test/inset-presets.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import PositionSection from '../src/style-panel/PositionSection.tsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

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
    await act(async () => {
      root.render(
        React.createElement(PositionSection as any, {
          read,
          busy: false,
          setProp: (prop: string, value: string) => set.push([prop, value]),
          clearProp: (prop: string | string[]) => cleared.push(...(Array.isArray(prop) ? prop : [prop])),
          liveSetProp: () => {},
          onProvenance: () => {},
          onSelectSelector: () => {},
        })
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
    check('a static element still gets them', stat.presets().length === 9, String(stat.presets().length));
    await stat.done();

    const rel = await mount({ position: 'relative' });
    check('and a relative one', rel.presets().length === 9, String(rel.presets().length));
    await rel.done();

    const bare = await mount({});
    check('and one with no position declared at all', bare.presets().length === 9, String(bare.presets().length));
    await bare.done();

    const abs = await mount({ position: 'absolute' });
    check('an absolute one gets all nine', abs.presets().length === 9, String(abs.presets().length));
    await abs.done();

    const fixed = await mount({ position: 'fixed' });
    check('and so does fixed', fixed.presets().length === 9, String(fixed.presets().length));
    await fixed.done();

    const sticky = await mount({ position: 'sticky' });
    check('and sticky', sticky.presets().length === 9, String(sticky.presets().length));
    await sticky.done();
  });

  test('z-index is always there too', async () => {
    for (const pos of ['static', 'relative', 'absolute', undefined] as const) {
      const m = await mount(pos ? { position: pos } : {});
      const z = m.host.querySelector('[aria-label="z-index"]');
      check(`z-index is present for position: ${pos ?? '(unset)'}`, !!z, m.host.innerHTML.slice(0, 120));
      await m.done();
    }
  });

  test('what a corner writes, and what it clears', async () => {
    const m = await mount({ position: 'absolute' });
    await m.press('Bottom right');
    check('a corner sets its two sides', m.set.length === 2, JSON.stringify(m.set));
    check('to zero', m.set.every(([, v]) => v === '0'), JSON.stringify(m.set));
    check(
      'namely bottom and right',
      m.set.map(([p]) => p).sort().join(',') === 'bottom,right',
      JSON.stringify(m.set)
    );
    check(
      'and the opposite sides are cleared',
      m.cleared.sort().join(',') === 'left,top',
      JSON.stringify(m.cleared)
    );
    await m.done();
  });

  test('an edge pins three sides', async () => {
    const m = await mount({ position: 'absolute' });
    await m.press('Left edge');
    check(
      'an edge sets three sides',
      m.set.map(([p]) => p).sort().join(',') === 'bottom,left,top',
      JSON.stringify(m.set)
    );
    check('and clears the fourth', m.cleared.join(',') === 'right', JSON.stringify(m.cleared));
    await m.done();
  });

  test('fill pins all four', async () => {
    const m = await mount({ position: 'absolute' });
    await m.press('Fill');
    check(
      'fill sets every side',
      m.set.map(([p]) => p).sort().join(',') === 'bottom,left,right,top',
      JSON.stringify(m.set)
    );
    check('with nothing left to clear', m.cleared.length === 0, JSON.stringify(m.cleared));
    await m.done();
  });

  test('which one lights up', async () => {
    const selected = (m: Awaited<ReturnType<typeof mount>>) =>
      m.presets().filter((b) => b.getAttribute('aria-checked') === 'true')
        .map((b) => b.getAttribute('aria-label'));

    const corner = await mount({ position: 'absolute', top: '0', left: '0' });
    check('the matching corner is shown as chosen', selected(corner).join(',') === 'Top left', JSON.stringify(selected(corner)));
    check('and only that one', selected(corner).length === 1, JSON.stringify(selected(corner)));
    await corner.done();

    const nudged = await mount({ position: 'absolute', top: '12px', left: '2rem' });
    check('a nudged corner still reads as that corner', selected(nudged).join(',') === 'Top left', JSON.stringify(selected(nudged)));
    await nudged.done();

    const edge = await mount({ position: 'absolute', top: '0', bottom: '0', left: '0' });
    check('three sides read as an edge', selected(edge).join(',') === 'Left edge', JSON.stringify(selected(edge)));
    await edge.done();

    const all = await mount({ position: 'absolute', top: '0', right: '0', bottom: '0', left: '0' });
    check('four sides read as fill', selected(all).join(',') === 'Fill', JSON.stringify(selected(all)));
    await all.done();

    const autos = await mount({ position: 'absolute', top: '0', left: 'auto' });
    check('an auto side does not count as pinned', selected(autos).length === 0, JSON.stringify(selected(autos)));
    await autos.done();

    const none = await mount({ position: 'absolute' });
    check('nothing set means nothing chosen', selected(none).length === 0, JSON.stringify(selected(none)));
    await none.done();
  });
});
