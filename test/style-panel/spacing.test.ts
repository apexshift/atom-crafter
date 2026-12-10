// Dragging a side of the spacing box.
// Ported from test/spacing.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SpacingFill, SpacingLabel } from '../../electron-renderer/features/style-panel/SpacingBox.tsx';
import { clampNonNegative, isNonNegative } from '../../electron-renderer/features/style-panel/lib/css-properties.ts';
import { stepNumberAtCaret } from '../../electron-renderer/features/style-panel/lib/number-step.ts';
import { sectionOf } from '../../electron-renderer/features/style-panel/lib/sections.ts';
import { spacingBands } from '../../electron-renderer/app/canvas/spacingBands.ts';
import type { ElementSpacing, SpacingKind, SpacingBand } from '../../electron-renderer/app/canvas/spacingBands.ts';
import type { SpacingHover } from '../../electron-renderer/features/style-panel/lib/host.ts';
import { setModifiers } from '../../electron-renderer/features/style-panel/lib/modifiers.ts';
import { HostReaderContext } from '../../electron-renderer/features/style-panel/styleStoreReader';
import { fakeHostReader } from '../helpers/fakeHostReader';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('spacing — dragging a side of the spacing box', () => {
  let container: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;
  let values: Record<string, string> = {};
  let committed: [string, string | null][] = [];
  let liveWrites: [string, string | null][] = [];
  const hovers: (SpacingHover | null)[] = [];
  const reader = fakeHostReader({ onSpacingHover: (hover: SpacingHover | null) => hovers.push(hover) });

  const read = (prop: string) => ({
    source: 'selected',
    selectedValue: { value: values[prop] ?? '', important: false },
    winner: { value: values[prop] ?? '', important: false },
    contributors: [],
  });
  const setProp = (prop: string, value: string | null) => committed.push([prop, value]);
  const liveSetProp = (prop: string, value: string | null) => liveWrites.push([prop, value]);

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
        React.createElement(HostReaderContext.Provider, { value: reader }, React.createElement(
          'div',
          null,
          React.createElement(asLoose(SpacingFill), {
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
            React.createElement(asLoose(SpacingLabel), {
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
        ))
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
  const props = (list: [string, string | null][]) => list.map(([prop]) => prop).sort().join(' ');
  const value = (list: [string, string | null][]) => list[0]?.[1] ?? '';

  beforeAll(() => {
    Element.prototype.setPointerCapture = function setPointerCapture() {};
    Element.prototype.releasePointerCapture = function releasePointerCapture() {};
    container = document.createElement('div');
    document.body.appendChild(container);
    reactRoot = createRoot(container);
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); });
    container.remove();
  });

  test('the bands and the numbers', async () => {
    await showBox('padding');
    expect([...container.querySelectorAll('.embed-editor_spacing-tri')].length === 4, 'the box has a band per side').toBe(true);

    let out = await dragOn(band('top'), { dy: -40 });
    expect(props(out) === 'padding-top', ['dragging a band writes that side', props(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(out.length === 1, ['and nothing else', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    out = await dragOn(band('top'), { dy: -40, shiftKey: true });
    expect(props(out) === 'padding-bottom padding-left padding-right padding-top', ['holding shift writes all four', props(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(new Set(out.map(([, v]) => v)).size === 1, ['to the same value', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    out = await dragOn(band('top'), { dy: -40, altKey: true });
    expect(props(out) === 'padding-bottom padding-top', ['holding alt writes the side and its opposite', props(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    out = await dragOn(band('left'), { dx: -40, altKey: true });
    expect(props(out) === 'padding-left padding-right', ['the pair for a side is across from it', props(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    out = await dragOn(number('top'), { dy: -40 });
    expect(props(out) === 'padding-top', ['dragging the number drags the side', props(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    out = await dragOn(number('top'), { dy: -40, shiftKey: true });
    expect(props(out) === 'padding-bottom padding-left padding-right padding-top', ['with shift, all four — from the number too', props(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    out = await dragOn(number('right'), { dx: 40, altKey: true });
    expect(props(out) === 'padding-left padding-right', ['and with alt, the pair', props(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    out = await dragOn(number('top'), { dy: 0 });
    await act(async () => {
      number('top').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 100 }));
      await settle(0);
    });
    expect(props(out) === 'edit', ['pressing a number without moving opens the editor', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!out.some(([p]) => p.startsWith('padding')), ['and writes nothing', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    out = await dragOn(number('top'), { dy: -40 });
    await act(async () => {
      number('top').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 60 }));
      await settle(0);
    });
    expect(!out.some(([p]) => p === 'edit'), ['dragging a number does not also open the editor', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    out = await dragOn(number('bottom'), { dy: 0, altKey: true });
    await act(async () => {
      number('bottom').dispatchEvent(
        new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 100, altKey: true })
      );
      await settle(0);
    });
    expect(out.some(([p, v]) => p === 'padding-bottom' && v === null), ['alt-clicking a number still clears it', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    out = await dragOn(band('top'), { dy: 40 });
    expect(parseFloat(value(out)) > 3, ['dragging padding inward grows it', value(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    out = await dragOn(band('top'), { dy: -40 });
    expect(parseFloat(value(out)) < 3, ['and dragging it outward shrinks it', value(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(parseFloat(await dragOn(band('top'), { dy: -4000 }).then(value)) === 0, ['never past zero', 'padding went negative'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await showBox('margin');
    out = await dragOn(band('top'), { dy: -40 });
    expect(parseFloat(value(out)) > 3, ['dragging a margin outward grows it', value(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(parseFloat(await dragOn(band('top'), { dy: 4000 }).then(value)) < 0, ['margins may go negative', 'margin clamped at zero'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    out = await dragOn(number('top'), { dy: -40, shiftKey: true });
    expect(props(out) === 'margin-bottom margin-left margin-right margin-top', ['and shift on a margin number reaches all four margins', props(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(/rem$/.test(String(value(out))), ['the value keeps the unit it had', String(value(out))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
      expect(new Set(liveWrites.map(([prop]) => prop)).size === 1, ['a drag starts on the side it was pressed on', JSON.stringify(liveWrites)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      liveWrites = [];
      await key('keydown', { key: 'Shift', shiftKey: true });
      expect(new Set(liveWrites.map(([prop]) => prop)).size === 4, ['holding shift mid-drag takes the other three with it', JSON.stringify(liveWrites)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      liveWrites = [];
      await key('keyup', { key: 'Shift', shiftKey: false });
      const putBack = liveWrites.filter(([, v]) => v === null).map(([prop]) => prop).sort();
      expect(putBack.join(' ') === 'padding-bottom padding-left padding-right', ['letting go of it puts the other three back', JSON.stringify(liveWrites)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      liveWrites = [];
      await key('keydown', { key: 'Alt', altKey: true });
      expect(new Set(liveWrites.map(([prop]) => prop)).size === 2, ['option mid-drag reaches across to the opposite side', JSON.stringify(liveWrites)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await send('pointerup', { clientX: 100, clientY: 60, altKey: true });
      expect(props(committed) === 'padding-bottom padding-top', ['and releasing writes the pair, not the side it started on', props(committed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(new Set(committed.map(([, v]) => v)).size === 1, ['to one value', JSON.stringify(committed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
      expect(props(committed) === 'padding-top', ['a shift let go of before release writes only the dragged side', props(committed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
    expect(last()?.sides.join(' ') === 'top', ['hovering a band reports it', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(last()?.kind === 'padding', ['as padding', last()?.kind].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(last()?.labels?.top === '3rem', ['with the value it is showing', JSON.stringify(last()?.labels)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const greedy = document.createElement('input');
    container.appendChild(greedy);
    greedy.addEventListener('keydown', (event) => event.stopPropagation());
    greedy.addEventListener('keyup', (event) => event.stopPropagation());

    await act(async () => {
      greedy.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Shift', shiftKey: true }));
      await settle(0);
    });
    expect(last()?.sides.length === 4, ['a key a field swallows still reaches the canvas', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => {
      greedy.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Shift', shiftKey: false }));
      await settle(0);
    });
    greedy.remove();

    await key('keydown', { key: 'Shift', shiftKey: true });
    expect(last()?.sides.slice().sort().join(' ') === 'bottom left right top', ['holding shift over it reports all four', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(last()?.labels?.left === '2rem', ['each with its own value', JSON.stringify(last()?.labels)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await key('keyup', { key: 'Shift', shiftKey: false });
    expect(last()?.sides.join(' ') === 'top', ['letting go reports the one side again', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await key('keydown', { key: 'Alt', altKey: true });
    expect(last()?.sides.slice().sort().join(' ') === 'bottom top', ['holding option reports the pair', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await key('keydown', { key: 'Shift', shiftKey: true, altKey: true });
    expect(last()?.sides.length === 4, ['adding shift over option widens to all four', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await key('keyup', { key: 'Shift', shiftKey: false, altKey: true });
    expect(last()?.sides.slice().sort().join(' ') === 'bottom top', ['and dropping shift falls back to the pair option names', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await key('keyup', { key: 'Alt', altKey: false });
    expect(last()?.sides.join(' ') === 'top', ['letting go of both is the one side again', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { setModifiers(true, false); await settle(0); });
    expect(last()?.sides.length === 4, ['a shift pressed with the canvas focused reaches the panel', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { setModifiers(false, true); await settle(0); });
    expect(last()?.sides.slice().sort().join(' ') === 'bottom top', ['and swapping it for option, from there too', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { setModifiers(false, false); await settle(0); });
    expect(last()?.sides.join(' ') === 'top', ['and releasing both goes back to the one side', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await key('keydown', { key: 'Shift', shiftKey: true });
    expect(last()?.sides.length === 4, ['shift again', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      await settle(0);
    });
    expect(last()?.sides.join(' ') === 'top', ['and the window losing focus drops what it can no longer see', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await leave(band('top'));
    expect(last() === null, ['leaving it reports nothing at all', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    hovers.length = 0;
    await enter(number('left'));
    expect(last()?.sides.join(' ') === 'left', ['hovering the number reports its side too', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await leave(number('left'));
    expect(last() === null, ['and leaving it clears', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await showBox('margin');
    hovers.length = 0;
    await enter(band('bottom'));
    expect(last()?.kind === 'margin', ['the margin box reports margin', JSON.stringify(last())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await leave(band('bottom'));
  });

  test('where those sides are on the page', () => {
    const box = { x: 100, y: 50, w: 400, h: 200 };
    const size = {
      padding: { top: 20, right: 10, bottom: 30, left: 10 },
      margin: { top: 8, right: 4, bottom: 8, left: 4 },
    };
    const of = (kind: SpacingKind, sides: string[]) => spacingBands(box, size, kind, sides);
    const top = of('padding', ['top'])[0];
    expect(top.y === 50 && top.x === 100, 'the padding-top band starts at the top of the box').toBe(true);
    expect(top.w === 400, ['is as wide as the box', `${top.w}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(top.h === 20, ['and as tall as the padding', `${top.h}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const bottom = of('padding', ['bottom'])[0];
    expect(bottom.y === 50 + 200 - 30, ['the padding-bottom band sits on the bottom edge', `${bottom.y}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const left = of('padding', ['left'])[0];
    expect(left.y === 50 && left.h === 200, ['a side band runs the height of the box', JSON.stringify(left)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(of('padding', ['top'])[0].w === 400, 'the top alone spans the whole width').toBe(true);
    const [tWithLeft, lWithTop] = of('padding', ['top', 'left']);
    expect(tWithLeft.x === 110 && tWithLeft.w === 390, ['with a side beside it, it starts after it', JSON.stringify(tWithLeft)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(lWithTop.h === 200, ['and the side keeps its full height', JSON.stringify(lWithTop)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(tWithLeft.x >= lWithTop.x + lWithTop.w, ['so no two bands overlap', `${JSON.stringify(tWithLeft)} over ${JSON.stringify(lWithTop)}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const mTop = of('margin', ['top'])[0];
    expect(mTop.y === 50 - 8 && mTop.h === 8, ['a margin band lies outside the box', JSON.stringify(mTop)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(mTop.x === 96 && mTop.w === 408, ['and spans the corners', JSON.stringify(mTop)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const mRight = of('margin', ['right'])[0];
    expect(mRight.x === 500, ['the right margin starts where the box ends', `${mRight.x}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const mLeft = of('margin', ['left'])[0];
    expect(mLeft.y === 42 && mLeft.h === 216, ['and a side margin runs the full height, margins included', JSON.stringify(mLeft)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(of('padding', ['top', 'right', 'bottom', 'left']).length === 4, 'all four is four bands').toBe(true);
    expect(of('padding', ['left', 'top']).map((b) => b.side).join(' ') === 'top left', 'and they come in reading order').toBe(true);
    expect(spacingBands(box, { padding: { top: 0, right: 0, bottom: 0, left: 0 } }, 'padding', ['top']).length === 0, 'a side with no spacing draws nothing').toBe(true);
    expect(spacingBands(null, size, 'padding', ['top']).length === 0, 'and neither does a box nobody measured').toBe(true);
    expect(spacingBands(box, {}, 'margin', ['top']).length === 0, 'nor a kind that was never reported').toBe(true);
  });

  test('the canvas draws what it is told', () => {
    const frame = fs.readFileSync(path.join(ROOT, 'frame', 'frameMode.ts'), 'utf8');
    expect(/type:\s*MSG\.modifiers/.test(frame), ['the page forwards the modifiers it hears', 'keys pressed with the canvas focused stay in the canvas'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/MSG\.modifiers[\s\S]{0,400}setModifiers\(/.test(
        fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'canvas', 'PreviewPane.tsx'), 'utf8')
      ), ['and the app passes them to the panel', 'the message arrives and goes nowhere'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const pane = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'canvas', 'PreviewPane.tsx'), 'utf8');
    expect(/spacingBands\(/.test(pane), 'the preview draws the bands').toBe(true);
    expect(/rects\[selPath\]/.test(pane), 'over the selected element').toBe(true);
    expect(/spacing\[selPath\]/.test(pane), 'from what the page measured').toBe(true);
    const css = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'canvas', 'PreviewPane.css'), 'utf8');
    expect(/\.spacing-band\.is-padding \{\s*--band: #ec4899;\s*\}/.test(css), 'padding is pink').toBe(true);
    expect(/\.spacing-band\.is-margin \{\s*--band: #3b82f6;\s*\}/.test(css), 'and margin is blue').toBe(true);
    const styleBody = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'style.tsx'), 'utf8');
    const layout = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'EditorCanvas.tsx'), 'utf8');
    expect(/onSpacingHover=\{setSpacingHover\}/.test(styleBody) && /spacingHover=\{spacingHover\}/.test(layout), ['the panel is wired to the canvas', 'the style panel reports a hover nothing is listening to'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const engine = fs.readFileSync(path.join(ROOT, 'frame', 'pageReports.ts'), 'utf8');
    expect(/spacing\[p\] = spacingForPath\(p\)/.test(engine), 'and the page reports its spacing').toBe(true);
  });

  test('the canvas sees it while it happens', async () => {
    await showBox('padding');
    liveWrites = [];
    await dragOn(band('top'), { dy: -40, shiftKey: true });
    expect(new Set(liveWrites.map(([p]) => p)).size === 4, ['every affected side updates live, not just on release', JSON.stringify(liveWrites)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a value the property cannot take', () => {
    expect(clampNonNegative('padding-top', '-4rem') === '0', 'a negative padding is zero').toBe(true);
    expect(clampNonNegative('row-gap', '-2px') === '0', 'a negative gap is zero').toBe(true);
    expect(clampNonNegative('column-gap', '-.5rem') === '0', 'so is a bare -0.5').toBe(true);
    expect(clampNonNegative('padding', '1rem -2rem') === '1rem 0', 'and each part of a pair').toBe(true);
    expect(clampNonNegative('padding-top', '4rem') === '4rem', 'a positive one is untouched').toBe(true);
    expect(clampNonNegative('margin-top', '-4rem') === '-4rem', 'a margin may be negative').toBe(true);
    expect(clampNonNegative('top', '-4rem') === '-4rem', 'an inset may be negative').toBe(true);
    expect(clampNonNegative('padding-top', 'clamp(1rem, -2vw, 3rem)') === 'clamp(1rem, -2vw, 3rem)', ['an expression is left to the browser', clampNonNegative('padding-top', 'clamp(1rem, -2vw, 3rem)')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clampNonNegative('padding-top', 'calc(100% - 2rem)') === 'calc(100% - 2rem)', 'including a subtraction that only looks like a sign').toBe(true);
    expect(clampNonNegative('row-gap', 'var(--gap-negative)') === 'var(--gap-negative)', 'and so is a variable').toBe(true);
    expect(clampNonNegative('padding-top', '-webkit-fill') === '-webkit-fill', 'a prefix is not a negative number').toBe(true);
    expect(isNonNegative('padding-inline-start') && !isNonNegative('margin-left'), 'padding is on the list, margin is not').toBe(true);

    expect(stepNumberAtCaret('1rem', 1, -1, 'whole', 0)?.text === '0rem', ['stepping down stops at zero', JSON.stringify(stepNumberAtCaret('1rem', 1, -1, 'whole', 0))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(stepNumberAtCaret('0rem', 1, -1, 'whole', 0)?.text === '0rem', ['and again at zero, it stays', JSON.stringify(stepNumberAtCaret('0rem', 1, -1, 'whole', 0))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(stepNumberAtCaret('0rem', 1, -1, 'whole')?.text === '-1rem', ['with no floor it goes negative, as a margin should', JSON.stringify(stepNumberAtCaret('0rem', 1, -1, 'whole'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('gap bands', () => {
    const spacing: ElementSpacing = {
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
    expect(both.length === 3, ['gap draws every measured space', JSON.stringify(both)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(both.filter((b) => b.side === 'column').length === 2, 'including two gaps on the same axis').toBe(true);

    const cols = spacingBands(box, spacing, 'gap', ['column']);
    expect(cols.length === 2, ['one axis draws only its own', JSON.stringify(cols)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(cols.every((b) => b.side === 'column'), ['and they are the column ones', JSON.stringify(cols)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const rows = spacingBands(box, spacing, 'gap', ['row']);
    expect(rows.length === 1 && rows[0].side === 'row', ['the other axis likewise', JSON.stringify(rows)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rows[0].x === 0 && rows[0].y === 50 && rows[0].w === 300 && rows[0].h === 24, ['the geometry is passed through', JSON.stringify(rows[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(spacingBands(box, { ...spacing, gaps: [] }, 'gap', ['row', 'column']).length === 0, 'no measured gaps draws nothing').toBe(true);
    expect(spacingBands(box, { padding: {}, margin: {} }, 'gap', ['row']).length === 0, 'and a missing gaps list does not throw').toBe(true);
    expect(spacingBands(null, spacing, 'gap', ['column']).length === 2, 'gap needs no box').toBe(true);
    expect(spacingBands(box, { gaps: [{ axis: 'row', x: 0, y: 0, w: 300, h: 0 }] }, 'gap', ['row']).length === 0, 'an empty band is skipped').toBe(true);
    expect(spacingBands(box, spacing, 'padding', ['top']).length === 1, 'padding still works').toBe(true);
    expect(spacingBands(box, spacing, 'margin', ['top']).length === 0, 'and margin still returns nothing when there is none').toBe(true);
  });

  test('a shorthand the box has no field for', () => {
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(sectionOf(`padding-${side}`) === 'spacing', [`padding-${side} belongs to the box`, sectionOf(`padding-${side}`)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(sectionOf(`margin-${side}`) === 'spacing', [`margin-${side} too`, sectionOf(`margin-${side}`)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(sectionOf('padding') === 'other', ['the padding shorthand does not', sectionOf('padding')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(sectionOf('margin') === 'other', ['nor the margin one', sectionOf('margin')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(sectionOf('padding-inline') === 'other', ['and neither does a longhand with no field', sectionOf('padding-inline')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(sectionOf('gap') === 'layout', ['a shorthand with a control keeps its section', sectionOf('gap')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
