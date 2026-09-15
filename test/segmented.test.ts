// The selected segment slides.
// Ported from test/segmented.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import DisplayControl from '../src/style-panel/DisplayControl.tsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
// Segment geometry — jsdom has no layout, so we define it here.
const TRACK = 320;
const PAD = 4;
const SEG = (TRACK - PAD * 2) / 4;

const index = (el: Element) => {
  const track = el.parentElement?.closest('[class*="embed-editor_display"]');
  const segs = [...(track?.querySelectorAll('.embed-editor_display-seg') ?? [])];
  return segs.indexOf(el as HTMLElement);
};

describe('segmented — display bar, sliding pill', () => {
  let host: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;

  const origOffsetLeft = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetLeft');
  const origOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');

  beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
      get() {
        if (!this.className?.includes?.('display-seg')) return 0;
        return PAD + index(this) * SEG;
      },
      configurable: true,
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      get() {
        return this.className?.includes?.('display-seg') ? SEG : TRACK;
      },
      configurable: true,
    });

    host = document.createElement('div');
    document.body.appendChild(host);
    reactRoot = createRoot(host);
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); });
    host.remove();
    if (origOffsetLeft) Object.defineProperty(HTMLElement.prototype, 'offsetLeft', origOffsetLeft);
    if (origOffsetWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', origOffsetWidth);
  });

  const show = async (value: string) => {
    await act(async () => {
      reactRoot.render(React.createElement(DisplayControl, { value, important: false, busy: false, onCommit: () => {} }));
    });
    await act(async () => {});
  };

  const pill = () => host.querySelector('.embed-editor_display-indicator');
  const at = () => {
    const style = pill()?.getAttribute('style') || '';
    const x = style.match(/translateX\(([-\d.]+)px\)/);
    const w = style.match(/width:\s*([\d.]+)px/);
    return x && w ? { x: Number(x[1]), width: Number(w[1]) } : null;
  };
  const segments = () => [...host.querySelectorAll('.embed-editor_display-seg')];

  describe('pill lands on the selection', () => {
    test('block — first segment', async () => {
      await show('block');
      expect(host.querySelectorAll('.embed-editor_display-indicator').length === 1, 'there is one pill, not four backgrounds').toBe(true);
      expect(at()?.x === PAD, ['and it starts on the selected segment', JSON.stringify(at())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(at()?.width === SEG, ['as wide as that segment', JSON.stringify(at())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('flex — second segment', async () => {
      await show('flex');
      expect(at()?.x === PAD + SEG, ['choosing the second moves it one segment along', JSON.stringify(at())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('grid — third segment', async () => {
      await show('grid');
      expect(at()?.x === PAD + SEG * 2, ['and the third, two', JSON.stringify(at())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('none — fourth segment, labelled', async () => {
      await show('none');
      expect(at()?.x === PAD + SEG * 3, ['an inline/none value puts it on the fourth', JSON.stringify(at())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(segments()[3]?.textContent === 'None', ['and the fourth reads as the value it holds', segments()[3]?.textContent].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('inline-block — fourth slot, different label', async () => {
      await show('inline-block');
      expect(at()?.x === PAD + SEG * 3, ['whatever that value is', JSON.stringify(at())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(segments()[3]?.textContent === 'In-block', ['with the label to match', segments()[3]?.textContent].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('nothing else claims to be selected', () => {
    test('exactly one segment is marked selected', async () => {
      await show('grid');
      const selected = segments().filter((el) => el.className.includes('is-selected'));
      expect(selected.length === 1, ['exactly one segment is marked selected', String(selected.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(selected[0]?.textContent === 'Grid', ['the one the pill is under', selected[0]?.textContent].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(segments().filter((el) => el.getAttribute('aria-checked') === 'true').length === 1, 'and it is announced as checked').toBe(true);
    });
  });

  describe('contents value', () => {
    test('is a segment, not a custom value', async () => {
      await show('contents');
      expect(segments().length === 4, ['contents is a segment, not a custom value', String(segments().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(at()?.x === PAD + SEG * 3, ['sitting in the fourth slot', JSON.stringify(at())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(segments()[3]?.textContent === 'Contents', ['labelled as itself', segments()[3]?.textContent].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(segments()[3]?.getAttribute('aria-checked') === 'true', 'and marked as the one that is on').toBe(true);
    });
  });

  describe('a value with no segment at all', () => {
    test('shows no segments and no pill', async () => {
      await show('var(--layout)');
      expect(segments().length === 0, 'a custom value shows no segments').toBe(true);
      expect(pill() === null, 'and no pill to hang over them').toBe(true);
    });

    test('coming back puts it where the value is', async () => {
      await show('flex');
      expect(at()?.x === PAD + SEG, ['coming back puts it where the value is', JSON.stringify(at())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('transition', () => {
    test('the pill can be animated once placed', async () => {
      await show('block');
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
      });
      expect(pill()?.className.includes('is-animated'), ['the pill can be animated once placed', pill()?.className ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('source checks', () => {
    test('every bar draws a pill in each of its tracks', () => {
      const panel = path.join(ROOT, 'src', 'style-panel');
      const bars = [
        'DisplayControl.tsx',
        'DirectionControl.tsx',
        'SizeSection.tsx',
        'PositionSection.tsx',
        'TypographySection.tsx',
        'FlexChildSection.tsx',
        'BordersSection.tsx',
        'SegmentedField.tsx',
      ];
      for (const file of bars) {
        const source = fs.readFileSync(path.join(panel, file), 'utf8');
        const tracks = (source.match(/className=\{`embed-editor_display /g) || []).length;
        const pills = (source.match(/<SegmentPill \/>/g) || []).length;
        expect(tracks > 0 && pills === tracks, [`${file.replace('.tsx', '')} draws a pill in each of its tracks`, `${pills} pills for ${tracks} tracks`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }

      const users = fs
        .readdirSync(panel)
        .filter((f) => f.endsWith('.tsx'))
        .filter((f) => fs.readFileSync(path.join(panel, f), 'utf8').includes('embed-editor_display-seg'));
      expect(users.every((f) => bars.includes(f)), ['and no other file renders segments without one', users.filter((f) => !bars.includes(f)).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('DisplayControl lists contents and no-box values', () => {
      const display = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'DisplayControl.tsx'), 'utf8');
      expect((display.match(/\{BOXLESS\.map\(/g) || []).length === 2, ['the menu lists it beside None, whichever menu it is', 'the two menus render the boxless group'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/contents: <>/.test(display), 'with a tooltip saying what it does').toBe(true);
      expect(/const BOXLESS = \['none', 'contents'\]/.test(display) && /\.\.\.INLINE, \.\.\.BOXLESS/.test(display), 'and it is a supported value, so the bar keeps it').toBe(true);
    });
  });

  describe('CSS checks', () => {
    test('pill carries background and moves', () => {
      const css = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'embed-editor.css'), 'utf8');
      const rule = (selector: string) => {
        const out: string[] = [];
        let from = 0;
        for (;;) {
          const at = css.indexOf(selector + ' {', from);
          if (at < 0) break;
          const end = css.indexOf('}', at);
          out.push(css.slice(at, end));
          from = end + 1;
        }
        return out.length ? out.join('\n') : null;
      };
      expect(/background:\s*var\(--surface-control\)/.test(rule('.embed-editor_display-indicator') || ''), 'the pill is the thing that carries the background').toBe(true);
      expect(/transition:\s*transform/.test(rule('.embed-editor_display-indicator.is-animated') || ''), 'and the thing that moves').toBe(true);
      expect(!/background/.test(rule('.embed-editor_display-seg.is-selected') || '') && !css.includes('.embed-editor_display-seg.is-selected:hover'), ['a selected segment has no background of its own', rule('.embed-editor_display-seg.is-selected') || 'no rule'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/background:\s*none/.test(rule('.embed-editor_display-seg:hover:not(:disabled)') || '') && /color:\s*var\(--color-text-primary\)/.test(rule('.embed-editor_display-seg:hover:not(:disabled)') || ''), ['hover moves the label, not a background', rule('.embed-editor_display-seg:hover:not(:disabled)') || 'no rule'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/background:\s*none/.test(rule('.embed-editor_display-arrow:hover:not(:disabled)') || ''), ['the chevron beside them agrees', rule('.embed-editor_display-arrow:hover:not(:disabled)') || 'no rule'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/z-index:\s*1/.test(rule('.embed-editor_display-seg') || ''), 'and the segments sit above the pill rather than under it').toBe(true);
    });
  });
});
