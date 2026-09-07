// Dragging a side of the spacing box.
// Ported from test/spacing.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SpacingFill, SpacingLabel } from '../src/style-panel/SpacingBox.tsx';
import { clampNonNegative, isNonNegative } from '../src/style-panel/lib/css-properties.ts';
import { stepNumberAtCaret } from '../src/style-panel/lib/number-step.ts';
import { sectionOf } from '../src/style-panel/lib/sections.ts';
import { spacingBands } from '../src/spacingBands.js';
import { setHost, setModifiers } from '../src/style-panel/lib/host.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('spacing — dragging a side of the spacing box', () => {
  let container: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;
  let values: Record<string, string> = {};
  let committed: [string, any][] = [];
  let liveWrites: [string, any][] = [];
  const hovers: any[] = [];

  const read = (prop: string) => ({
    source: 'selected',
    selectedValue: { value: values[prop] ?? '', important: false },
    winner: { value: values[prop] ?? '', important: false },
    contributors: [],
  });
  const setProp = (prop: string, value: any) => committed.push([prop, value]);
  const liveSetProp = (prop: string, value: any) => liveWrites.push([prop, value]);

  const showBox = async (kind: 'padding' | 'margin') => {
    const prefix = kind === 'padding' ? 'padding-' : 'margin-';
    values = {
      [`${prefix}top`]: '3rem',
      [`${prefix}right`]: '2rem',
      [`${prefix}bottom`]: '2rem',
      [`${prefix}left`]: '2rem',
    };
    await act(async () => {
      reactRoot.render(
        React.createElement(
          'div',
          null,
          React.createElement(SpacingFill as any, {
            frame: kind,
            inward: kind === 'padding',
            propFor: (side: string) => `${prefix}${side}`,
            read,
            busy: false,
            setProp,
            liveSetProp,
            onLive: () => {},
            onLiveEnd: () => {},
          }),
          ...['top', 'right', 'bottom', 'left'].map((side) =>
            React.createElement(SpacingLabel as any, {
              key: side,
              prop: `${prefix}${side}`,
              side,
              emptyLabel: '0',
              read,
              busy: false,
              clearProp: (prop: string) => committed.push([prop, null]),
              onEdit: (prop: string) => committed.push(['edit', prop]),
              variables: [],
              setProp,
              liveSetProp,
              onLive: () => {},
              onLiveEnd: () => {},
            })
          )
        )
      );
      await settle(10);
    });
  };

  const dragOn = async (el: Element, { dx = 0, dy = 0, ...mods }: { dx?: number; dy?: number; shiftKey?: boolean; altKey?: boolean }) => {
    committed = [];
    liveWrites = [];
    const send = (type: string, x: number, y: number) =>
      act(async () => {
        el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, ...mods }));
        await settle(0);
      });
    await send('pointerdown', 100, 100);
    await send('pointermove', 100 + dx, 100 + dy);
    await act(async () => { await settle(20); });
    await send('pointerup', 100 + dx, 100 + dy);
    return committed;
  };
  const band = (side: string) => container.querySelector(`.embed-editor_spacing-tri.is-${side}`)!;
  const number = (side: string) => container.querySelector(`.embed-editor_spacing-${side}`)!;
  const props = (list: [string, any][]) => list.map(([prop]) => prop).sort().join(' ');
  const value = (list: [string, any][]) => list[0]?.[1];

  beforeAll(() => {
    Element.prototype.setPointerCapture = function setPointerCapture() {};
    Element.prototype.releasePointerCapture = function releasePointerCapture() {};
    container = document.createElement('div');
    document.body.appendChild(container);
    reactRoot = createRoot(container);
    setHost({ onSpacingHover: (hover: any) => hovers.push(hover) } as any);
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); });
    container.remove();
  });

  test('the bands and the numbers', async () => {
    await showBox('padding');
    check('the box has a band per side', [...container.querySelectorAll('.embed-editor_spacing-tri')].length === 4);

    let out = await dragOn(band('top'), { dy: -40 });
    check('dragging a band writes that side', props(out) === 'padding-top', props(out));
    check('and nothing else', out.length === 1, JSON.stringify(out));

    out = await dragOn(band('top'), { dy: -40, shiftKey: true });
    check(
      'holding shift writes all four',
      props(out) === 'padding-bottom padding-left padding-right padding-top',
      props(out)
    );
    check(
      'to the same value',
      new Set(out.map(([, v]) => v)).size === 1,
      JSON.stringify(out)
    );

    out = await dragOn(band('top'), { dy: -40, altKey: true });
    check(
      'holding alt writes the side and its opposite',
      props(out) === 'padding-bottom padding-top',
      props(out)
    );

    out = await dragOn(band('left'), { dx: -40, altKey: true });
    check('the pair for a side is across from it', props(out) === 'padding-left padding-right', props(out));

    out = await dragOn(number('top'), { dy: -40 });
    check('dragging the number drags the side', props(out) === 'padding-top', props(out));
    out = await dragOn(number('top'), { dy: -40, shiftKey: true });
    check(
      'with shift, all four — from the number too',
      props(out) === 'padding-bottom padding-left padding-right padding-top',
      props(out)
    );
    out = await dragOn(number('right'), { dx: 40, altKey: true });
    check('and with alt, the pair', props(out) === 'padding-left padding-right', props(out));

    out = await dragOn(number('top'), { dy: 0 });
    await act(async () => {
      number('top').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 100 }));
      await settle(0);
    });
    check('pressing a number without moving opens the editor', props(out) === 'edit', JSON.stringify(out));
    check('and writes nothing', !out.some(([p]) => p.startsWith('padding')), JSON.stringify(out));

    out = await dragOn(number('top'), { dy: -40 });
    await act(async () => {
      number('top').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 60 }));
      await settle(0);
    });
    check('dragging a number does not also open the editor', !out.some(([p]) => p === 'edit'), JSON.stringify(out));

    out = await dragOn(number('bottom'), { dy: 0, altKey: true });
    await act(async () => {
      number('bottom').dispatchEvent(
        new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 100, altKey: true })
      );
      await settle(0);
    });
    check('alt-clicking a number still clears it', out.some(([p, v]) => p === 'padding-bottom' && v === null), JSON.stringify(out));

    out = await dragOn(band('top'), { dy: 40 });
    check('dragging padding inward grows it', parseFloat(value(out)) > 3, value(out));
    out = await dragOn(band('top'), { dy: -40 });
    check('and dragging it outward shrinks it', parseFloat(value(out)) < 3, value(out));
    check('never past zero', parseFloat(await dragOn(band('top'), { dy: -4000 }).then(value)) === 0, 'padding went negative');

    await showBox('margin');
    out = await dragOn(band('top'), { dy: -40 });
    check('dragging a margin outward grows it', parseFloat(value(out)) > 3, value(out));
    check('margins may go negative', parseFloat(await dragOn(band('top'), { dy: 4000 }).then(value)) < 0, 'margin clamped at zero');
    out = await dragOn(number('top'), { dy: -40, shiftKey: true });
    check(
      'and shift on a margin number reaches all four margins',
      props(out) === 'margin-bottom margin-left margin-right margin-top',
      props(out)
    );

    check('the value keeps the unit it had', /rem$/.test(String(value(out))), String(value(out)));
  });

  test('a modifier pressed mid-drag', async () => {
    await showBox('padding');
    {
      const el = number('top');
      const send = (type: string, opts: Record<string, unknown>) =>
        act(async () => {
          el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 100, clientY: 100, ...opts }));
          await settle(0);
        });
      const key = (type: string, opts: Record<string, unknown>) =>
        act(async () => {
          window.dispatchEvent(new KeyboardEvent(type, { bubbles: true, ...opts }));
          await settle(20);
        });

      committed = [];
      liveWrites = [];
      await send('pointerdown', { clientX: 100, clientY: 100 });
      await send('pointermove', { clientX: 100, clientY: 60 });
      await act(async () => { await settle(20); });
      check(
        'a drag starts on the side it was pressed on',
        new Set(liveWrites.map(([prop]) => prop)).size === 1,
        JSON.stringify(liveWrites)
      );

      liveWrites = [];
      await key('keydown', { key: 'Shift', shiftKey: true });
      check(
        'holding shift mid-drag takes the other three with it',
        new Set(liveWrites.map(([prop]) => prop)).size === 4,
        JSON.stringify(liveWrites)
      );

      liveWrites = [];
      await key('keyup', { key: 'Shift', shiftKey: false });
      const putBack = liveWrites.filter(([, v]) => v === null).map(([prop]) => prop).sort();
      check(
        'letting go of it puts the other three back',
        putBack.join(' ') === 'padding-bottom padding-left padding-right',
        JSON.stringify(liveWrites)
      );

      liveWrites = [];
      await key('keydown', { key: 'Alt', altKey: true });
      check(
        'option mid-drag reaches across to the opposite side',
        new Set(liveWrites.map(([prop]) => prop)).size === 2,
        JSON.stringify(liveWrites)
      );
      await send('pointerup', { clientX: 100, clientY: 60, altKey: true });
      check(
        'and releasing writes the pair, not the side it started on',
        props(committed) === 'padding-bottom padding-top',
        props(committed)
      );
      check('to one value', new Set(committed.map(([, v]) => v)).size === 1, JSON.stringify(committed));
    }

    {
      const el = number('top');
      committed = [];
      liveWrites = [];
      await act(async () => {
        el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100, shiftKey: true }));
        await settle(0);
      });
      await act(async () => {
        el.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 100, clientY: 60, shiftKey: true }));
        await settle(20);
      });
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Shift', shiftKey: false }));
        await settle(20);
      });
      await act(async () => {
        el.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 100, clientY: 60 }));
        await settle(0);
      });
      check(
        'a shift let go of before release writes only the dragged side',
        props(committed) === 'padding-top',
        props(committed)
      );
    }
  });

  test('pointing at a side, as opposed to changing it', async () => {
    await showBox('padding');
    const enter = (el: Element, mods: Record<string, unknown> = {}) =>
      act(async () => {
        el.dispatchEvent(new MouseEvent('pointerover', { bubbles: true, ...mods }));
        el.dispatchEvent(new MouseEvent('pointerenter', { bubbles: false, ...mods }));
        await settle(0);
      });
    const leave = (el: Element) =>
      act(async () => {
        el.dispatchEvent(
          new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body })
        );
        await settle(0);
      });
    const key = (type: string, mods: Record<string, unknown>) =>
      act(async () => {
        window.dispatchEvent(new KeyboardEvent(type, { bubbles: true, ...mods }));
        await settle(0);
      });
    const last = () => hovers[hovers.length - 1];

    hovers.length = 0;
    await enter(band('top'));
    check('hovering a band reports it', last()?.sides.join(' ') === 'top', JSON.stringify(last()));
    check('as padding', last()?.kind === 'padding', last()?.kind);
    check('with the value it is showing', last()?.labels?.top === '3rem', JSON.stringify(last()?.labels));

    const greedy = document.createElement('input');
    container.appendChild(greedy);
    greedy.addEventListener('keydown', (event) => event.stopPropagation());
    greedy.addEventListener('keyup', (event) => event.stopPropagation());

    await act(async () => {
      greedy.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Shift', shiftKey: true }));
      await settle(0);
    });
    check(
      'a key a field swallows still reaches the canvas',
      last()?.sides.length === 4,
      JSON.stringify(last())
    );
    await act(async () => {
      greedy.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Shift', shiftKey: false }));
      await settle(0);
    });
    greedy.remove();

    await key('keydown', { key: 'Shift', shiftKey: true });
    check(
      'holding shift over it reports all four',
      last()?.sides.slice().sort().join(' ') === 'bottom left right top',
      JSON.stringify(last())
    );
    check('each with its own value', last()?.labels?.left === '2rem', JSON.stringify(last()?.labels));
    await key('keyup', { key: 'Shift', shiftKey: false });
    check('letting go reports the one side again', last()?.sides.join(' ') === 'top', JSON.stringify(last()));

    await key('keydown', { key: 'Alt', altKey: true });
    check(
      'holding option reports the pair',
      last()?.sides.slice().sort().join(' ') === 'bottom top',
      JSON.stringify(last())
    );

    await key('keydown', { key: 'Shift', shiftKey: true, altKey: true });
    check('adding shift over option widens to all four', last()?.sides.length === 4, JSON.stringify(last()));
    await key('keyup', { key: 'Shift', shiftKey: false, altKey: true });
    check(
      'and dropping shift falls back to the pair option names',
      last()?.sides.slice().sort().join(' ') === 'bottom top',
      JSON.stringify(last())
    );
    await key('keyup', { key: 'Alt', altKey: false });
    check('letting go of both is the one side again', last()?.sides.join(' ') === 'top', JSON.stringify(last()));

    await act(async () => { setModifiers(true, false); await settle(0); });
    check(
      'a shift pressed with the canvas focused reaches the panel',
      last()?.sides.length === 4,
      JSON.stringify(last())
    );
    await act(async () => { setModifiers(false, true); await settle(0); });
    check(
      'and swapping it for option, from there too',
      last()?.sides.slice().sort().join(' ') === 'bottom top',
      JSON.stringify(last())
    );
    await act(async () => { setModifiers(false, false); await settle(0); });
    check(
      'and releasing both goes back to the one side',
      last()?.sides.join(' ') === 'top',
      JSON.stringify(last())
    );

    await key('keydown', { key: 'Shift', shiftKey: true });
    check('shift again', last()?.sides.length === 4, JSON.stringify(last()));
    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      await settle(0);
    });
    check(
      'and the window losing focus drops what it can no longer see',
      last()?.sides.join(' ') === 'top',
      JSON.stringify(last())
    );

    await leave(band('top'));
    check('leaving it reports nothing at all', last() === null, JSON.stringify(last()));

    hovers.length = 0;
    await enter(number('left'));
    check('hovering the number reports its side too', last()?.sides.join(' ') === 'left', JSON.stringify(last()));
    await leave(number('left'));
    check('and leaving it clears', last() === null, JSON.stringify(last()));

    await showBox('margin');
    hovers.length = 0;
    await enter(band('bottom'));
    check('the margin box reports margin', last()?.kind === 'margin', JSON.stringify(last()));
    await leave(band('bottom'));
  });

  test('where those sides are on the page', () => {
    const box = { x: 100, y: 50, w: 400, h: 200 };
    const size = {
      padding: { top: 20, right: 10, bottom: 30, left: 10 },
      margin: { top: 8, right: 4, bottom: 8, left: 4 },
    };
    const of = (kind: string, sides: string[]) => spacingBands(box, size, kind, sides);
    const top = of('padding', ['top'])[0];
    check('the padding-top band starts at the top of the box', top.y === 50 && top.x === 100);
    check('is as wide as the box', top.w === 400, `${top.w}`);
    check('and as tall as the padding', top.h === 20, `${top.h}`);

    const bottom = of('padding', ['bottom'])[0];
    check('the padding-bottom band sits on the bottom edge', bottom.y === 50 + 200 - 30, `${bottom.y}`);

    const left = of('padding', ['left'])[0];
    check('a side band runs the height of the box', left.y === 50 && left.h === 200, JSON.stringify(left));
    check('the top alone spans the whole width', of('padding', ['top'])[0].w === 400);
    const [tWithLeft, lWithTop] = of('padding', ['top', 'left']);
    check('with a side beside it, it starts after it', tWithLeft.x === 110 && tWithLeft.w === 390, JSON.stringify(tWithLeft));
    check('and the side keeps its full height', lWithTop.h === 200, JSON.stringify(lWithTop));
    check(
      'so no two bands overlap',
      tWithLeft.x >= lWithTop.x + lWithTop.w,
      `${JSON.stringify(tWithLeft)} over ${JSON.stringify(lWithTop)}`
    );

    const mTop = of('margin', ['top'])[0];
    check('a margin band lies outside the box', mTop.y === 50 - 8 && mTop.h === 8, JSON.stringify(mTop));
    check('and spans the corners', mTop.x === 96 && mTop.w === 408, JSON.stringify(mTop));
    const mRight = of('margin', ['right'])[0];
    check('the right margin starts where the box ends', mRight.x === 500, `${mRight.x}`);
    const mLeft = of('margin', ['left'])[0];
    check(
      'and a side margin runs the full height, margins included',
      mLeft.y === 42 && mLeft.h === 216,
      JSON.stringify(mLeft)
    );

    check('all four is four bands', of('padding', ['top', 'right', 'bottom', 'left']).length === 4);
    check('and they come in reading order', of('padding', ['left', 'top']).map((b: any) => b.side).join(' ') === 'top left');
    check(
      'a side with no spacing draws nothing',
      spacingBands(box, { padding: { top: 0, right: 0, bottom: 0, left: 0 } }, 'padding', ['top']).length === 0
    );
    check('and neither does a box nobody measured', spacingBands(null, size, 'padding', ['top']).length === 0);
    check('nor a kind that was never reported', spacingBands(box, {}, 'margin', ['top']).length === 0);
  });

  test('the canvas draws what it is told', () => {
    const frame = fs.readFileSync(path.join(ROOT, 'electron', 'preload.js'), 'utf8');
    check(
      'the page forwards the modifiers it hears',
      /type: 'avb:modifiers'/.test(frame),
      'keys pressed with the canvas focused stay in the canvas'
    );
    check(
      'and the app passes them to the panel',
      /avb:modifiers'[\s\S]{0,400}setModifiers\(/.test(
        fs.readFileSync(path.join(ROOT, 'src', 'panels', 'PreviewPane.jsx'), 'utf8')
      ),
      'the message arrives and goes nowhere'
    );
    const pane = fs.readFileSync(path.join(ROOT, 'src', 'panels', 'PreviewPane.jsx'), 'utf8');
    check('the preview draws the bands', /spacingBands\(/.test(pane));
    check('over the selected element', /rects\[selPath\]/.test(pane));
    check('from what the page measured', /spacing\[selPath\]/.test(pane));
    const css = fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8');
    check('padding is pink', /\.spacing-band\.is-padding \{ --band: #ec4899; \}/.test(css));
    check('and margin is blue', /\.spacing-band\.is-margin \{ --band: #3b82f6; \}/.test(css));
    const app = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
    check(
      'the panel is wired to the canvas',
      /onSpacingHover=\{setSpacingHover\}/.test(app) && /spacingHover=\{spacingHover\}/.test(app),
      'the style panel reports a hover nothing is listening to'
    );
    const preload = fs.readFileSync(path.join(ROOT, 'electron', 'preload.js'), 'utf8');
    check('and the page reports its spacing', /spacing\[p\] = spacingForPath\(p\)/.test(preload));
  });

  test('the canvas sees it while it happens', async () => {
    await showBox('padding');
    liveWrites = [];
    await dragOn(band('top'), { dy: -40, shiftKey: true });
    check(
      'every affected side updates live, not just on release',
      new Set(liveWrites.map(([p]) => p)).size === 4,
      JSON.stringify(liveWrites)
    );
  });

  test('a value the property cannot take', () => {
    check('a negative padding is zero', clampNonNegative('padding-top', '-4rem') === '0');
    check('a negative gap is zero', clampNonNegative('row-gap', '-2px') === '0');
    check('so is a bare -0.5', clampNonNegative('column-gap', '-.5rem') === '0');
    check('and each part of a pair', clampNonNegative('padding', '1rem -2rem') === '1rem 0');
    check('a positive one is untouched', clampNonNegative('padding-top', '4rem') === '4rem');
    check('a margin may be negative', clampNonNegative('margin-top', '-4rem') === '-4rem');
    check('an inset may be negative', clampNonNegative('top', '-4rem') === '-4rem');
    check(
      'an expression is left to the browser',
      clampNonNegative('padding-top', 'clamp(1rem, -2vw, 3rem)') === 'clamp(1rem, -2vw, 3rem)',
      clampNonNegative('padding-top', 'clamp(1rem, -2vw, 3rem)')
    );
    check(
      'including a subtraction that only looks like a sign',
      clampNonNegative('padding-top', 'calc(100% - 2rem)') === 'calc(100% - 2rem)'
    );
    check(
      'and so is a variable',
      clampNonNegative('row-gap', 'var(--gap-negative)') === 'var(--gap-negative)'
    );
    check('a prefix is not a negative number', clampNonNegative('padding-top', '-webkit-fill') === '-webkit-fill');
    check('padding is on the list, margin is not', isNonNegative('padding-inline-start') && !isNonNegative('margin-left'));

    check(
      'stepping down stops at zero',
      stepNumberAtCaret('1rem', 1, -1, 'whole', 0)?.text === '0rem',
      JSON.stringify(stepNumberAtCaret('1rem', 1, -1, 'whole', 0))
    );
    check(
      'and again at zero, it stays',
      stepNumberAtCaret('0rem', 1, -1, 'whole', 0)?.text === '0rem',
      JSON.stringify(stepNumberAtCaret('0rem', 1, -1, 'whole', 0))
    );
    check(
      'with no floor it goes negative, as a margin should',
      stepNumberAtCaret('0rem', 1, -1, 'whole')?.text === '-1rem',
      JSON.stringify(stepNumberAtCaret('0rem', 1, -1, 'whole'))
    );
  });

  test('gap bands', () => {
    const spacing = {
      padding: { top: 10, right: 10, bottom: 10, left: 10 },
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      gaps: [
        { axis: 'column', x: 100, y: 0, w: 24, h: 50 },
        { axis: 'column', x: 200, y: 0, w: 24, h: 50 },
        { axis: 'row', x: 0, y: 50, w: 300, h: 24 },
      ],
    };
    const box = { x: 0, y: 0, w: 300, h: 200 };

    const both = spacingBands(box, spacing, 'gap', ['row', 'column']);
    check('gap draws every measured space', both.length === 3, JSON.stringify(both));
    check('including two gaps on the same axis', both.filter((b: any) => b.side === 'column').length === 2);

    const cols = spacingBands(box, spacing, 'gap', ['column']);
    check('one axis draws only its own', cols.length === 2, JSON.stringify(cols));
    check('and they are the column ones', cols.every((b: any) => b.side === 'column'), JSON.stringify(cols));
    const rows = spacingBands(box, spacing, 'gap', ['row']);
    check('the other axis likewise', rows.length === 1 && rows[0].side === 'row', JSON.stringify(rows));
    check('the geometry is passed through', rows[0].x === 0 && rows[0].y === 50 && rows[0].w === 300 && rows[0].h === 24, JSON.stringify(rows[0]));

    check('no measured gaps draws nothing', spacingBands(box, { ...spacing, gaps: [] }, 'gap', ['row', 'column']).length === 0);
    check('and a missing gaps list does not throw', spacingBands(box, { padding: {}, margin: {} }, 'gap', ['row']).length === 0);
    check('gap needs no box', spacingBands(null, spacing, 'gap', ['column']).length === 2);
    check(
      'an empty band is skipped',
      spacingBands(box, { gaps: [{ axis: 'row', x: 0, y: 0, w: 300, h: 0 }] }, 'gap', ['row']).length === 0
    );
    check('padding still works', spacingBands(box, spacing, 'padding', ['top']).length === 1);
    check('and margin still returns nothing when there is none', spacingBands(box, spacing, 'margin', ['top']).length === 0);
  });

  test('a shorthand the box has no field for', () => {
    for (const side of ['top', 'right', 'bottom', 'left']) {
      check(`padding-${side} belongs to the box`, sectionOf(`padding-${side}`) === 'spacing', sectionOf(`padding-${side}`));
      check(`margin-${side} too`, sectionOf(`margin-${side}`) === 'spacing', sectionOf(`margin-${side}`));
    }
    check('the padding shorthand does not', sectionOf('padding') === 'other', sectionOf('padding'));
    check('nor the margin one', sectionOf('margin') === 'other', sectionOf('margin'));
    check('and neither does a longhand with no field', sectionOf('padding-inline') === 'other', sectionOf('padding-inline'));
    check('a shorthand with a control keeps its section', sectionOf('gap') === 'layout', sectionOf('gap'));
  });
});
