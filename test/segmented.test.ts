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

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

// Segment geometry — jsdom has no layout, so we define it here.
const TRACK = 320;
const PAD = 4;
const SEG = (TRACK - PAD * 2) / 4;

const index = (el: Element) =>
  [...(el.parentElement?.children ?? [])].filter((n) => n.tagName === 'BUTTON').indexOf(el as HTMLElement);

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
      reactRoot.render(React.createElement(DisplayControl, { value, busy: false, onCommit: () => {} }));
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
      check('there is one pill, not four backgrounds', host.querySelectorAll('.embed-editor_display-indicator').length === 1);
      check('and it starts on the selected segment', at()?.x === PAD, JSON.stringify(at()));
      check('as wide as that segment', at()?.width === SEG, JSON.stringify(at()));
    });

    test('flex — second segment', async () => {
      await show('flex');
      check('choosing the second moves it one segment along', at()?.x === PAD + SEG, JSON.stringify(at()));
    });

    test('grid — third segment', async () => {
      await show('grid');
      check('and the third, two', at()?.x === PAD + SEG * 2, JSON.stringify(at()));
    });

    test('none — fourth segment, labelled', async () => {
      await show('none');
      check('an inline/none value puts it on the fourth', at()?.x === PAD + SEG * 3, JSON.stringify(at()));
      check('and the fourth reads as the value it holds', segments()[3]?.textContent === 'None', segments()[3]?.textContent);
    });

    test('inline-block — fourth slot, different label', async () => {
      await show('inline-block');
      check('whatever that value is', at()?.x === PAD + SEG * 3, JSON.stringify(at()));
      check('with the label to match', segments()[3]?.textContent === 'In-block', segments()[3]?.textContent);
    });
  });

  describe('nothing else claims to be selected', () => {
    test('exactly one segment is marked selected', async () => {
      await show('grid');
      const selected = segments().filter((el) => el.className.includes('is-selected'));
      check('exactly one segment is marked selected', selected.length === 1, String(selected.length));
      check('the one the pill is under', selected[0]?.textContent === 'Grid', selected[0]?.textContent);
      check('and it is announced as checked', segments().filter((el) => el.getAttribute('aria-checked') === 'true').length === 1);
    });
  });

  describe('contents value', () => {
    test('is a segment, not a custom value', async () => {
      await show('contents');
      check('contents is a segment, not a custom value', segments().length === 4, String(segments().length));
      check('sitting in the fourth slot', at()?.x === PAD + SEG * 3, JSON.stringify(at()));
      check('labelled as itself', segments()[3]?.textContent === 'Contents', segments()[3]?.textContent);
      check('and marked as the one that is on', segments()[3]?.getAttribute('aria-checked') === 'true');
    });
  });

  describe('a value with no segment at all', () => {
    test('shows no segments and no pill', async () => {
      await show('var(--layout)');
      check('a custom value shows no segments', segments().length === 0);
      check('and no pill to hang over them', pill() === null);
    });

    test('coming back puts it where the value is', async () => {
      await show('flex');
      check('coming back puts it where the value is', at()?.x === PAD + SEG, JSON.stringify(at()));
    });
  });

  describe('transition', () => {
    test('the pill can be animated once placed', async () => {
      await show('block');
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
      });
      check('the pill can be animated once placed', pill()?.className.includes('is-animated'), pill()?.className ?? undefined);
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
        check(
          `${file.replace('.tsx', '')} draws a pill in each of its tracks`,
          tracks > 0 && pills === tracks,
          `${pills} pills for ${tracks} tracks`
        );
      }

      const users = fs
        .readdirSync(panel)
        .filter((f) => f.endsWith('.tsx'))
        .filter((f) => fs.readFileSync(path.join(panel, f), 'utf8').includes('embed-editor_display-seg'));
      check(
        'and no other file renders segments without one',
        users.every((f) => bars.includes(f)),
        users.filter((f) => !bars.includes(f)).join(', ')
      );
    });

    test('DisplayControl lists contents and no-box values', () => {
      const display = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'DisplayControl.tsx'), 'utf8');
      check('the menu lists it beside None, whichever menu it is', (display.match(/\{BOXLESS\.map\(/g) || []).length === 2, 'the two menus render the boxless group');
      check('with a tooltip saying what it does', /contents: <>/.test(display));
      check('and it is a supported value, so the bar keeps it', /const BOXLESS = \['none', 'contents'\]/.test(display) && /\.\.\.INLINE, \.\.\.BOXLESS/.test(display));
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
      check('the pill is the thing that carries the background', /background:\s*var\(--surface-control\)/.test(rule('.embed-editor_display-indicator') || ''));
      check('and the thing that moves', /transition:\s*transform/.test(rule('.embed-editor_display-indicator.is-animated') || ''));
      check('a selected segment has no background of its own', !/background/.test(rule('.embed-editor_display-seg.is-selected') || '') && !css.includes('.embed-editor_display-seg.is-selected:hover'), rule('.embed-editor_display-seg.is-selected') || 'no rule');
      check('hover moves the label, not a background', /background:\s*none/.test(rule('.embed-editor_display-seg:hover:not(:disabled)') || '') && /color:\s*var\(--color-text-primary\)/.test(rule('.embed-editor_display-seg:hover:not(:disabled)') || ''), rule('.embed-editor_display-seg:hover:not(:disabled)') || 'no rule');
      check('the chevron beside them agrees', /background:\s*none/.test(rule('.embed-editor_display-arrow:hover:not(:disabled)') || ''), rule('.embed-editor_display-arrow:hover:not(:disabled)') || 'no rule');
      check('and the segments sit above the pill rather than under it', /z-index:\s*1/.test(rule('.embed-editor_display-seg') || ''));
    });
  });
});
