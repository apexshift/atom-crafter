// @vitest-environment jsdom
// The CSS value field's two halves: the colouring, and the arrow keys.
// Ported from test/css-code.js

import { cssTokens, highlightCss, stepNumberAt, stepSize, caretOffset, setCaretOffset } from '../../electron-renderer/features/style-panel/lib/css-code.ts';
const same = (what: string, got: unknown, want: unknown) =>
  expect(JSON.stringify(got) === JSON.stringify(want), [what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

describe('css-code — colouring, stepping, caret', () => {
  test('tokens rebuild every value', () => {
    const VALUES = [
      'clamp(16 / 16 * 1rem, ((100vw - 20rem) / 60) * 1.5, 2.5rem)',
      'calc(100% - 4px)',
      'system-ui, sans-serif',
      '"Inter", ui-sans-serif',
      'var(--space-1, 0.5rem)',
      '#c4afff',
      '0.33em',
      '-3px',
      '.5e2%',
      '/* the site gutter */ 1rem',
      '',
    ];
    for (const value of VALUES) {
      same(`tokens rebuild "${value}"`, cssTokens(value).map((t) => t.text).join(''), value);
      const text = highlightCss(value)
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
      same(`paint keeps "${value}"`, text, value);
    }
    same('number and unit split', cssTokens('16px').map((t) => `${t.kind}:${t.text}`), ['num:16', 'unit:px']);
    same('function before its paren', cssTokens('clamp(').map((t) => t.kind), ['fn', 'plain']);
    same('custom property', cssTokens('--space-1').map((t) => t.kind), ['prop']);
    expect(!highlightCss('a < b & c').includes('<b'), ['markup escapes', highlightCss('a < b & c')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('stepping', () => {
    same('alt is a tenth', stepSize({ altKey: true }), 0.1);
    same('shift is ten', stepSize({ shiftKey: true }), 10);
    same('plain is one', stepSize({}), 1);

    same('up', stepNumberAt('8', 1, 1), { text: '9', caret: 1 });
    same('down from the left edge', stepNumberAt('8', 0, -1), { text: '7', caret: 1 });
    same('with a unit', stepNumberAt('16px', 2, 10), { text: '26px', caret: 2 });
    same('a tenth keeps its decimal', stepNumberAt('1.5rem', 3, 0.1), { text: '1.6rem', caret: 3 });
    same('float noise is rounded off', stepNumberAt('0.2', 3, 0.1), { text: '.3', caret: 2 });
    same('the number the caret is in', stepNumberAt('clamp(1rem, 2vw, 3rem)', 12, 1), { text: 'clamp(1rem, 3vw, 3rem)', caret: 13 });
    same('a signed number keeps its sign', stepNumberAt('-4px', 2, 1), { text: '-3px', caret: 2 });
    same('down through zero', stepNumberAt('1px', 1, -2), { text: '-1px', caret: 2 });
    same('an operator is not a sign', stepNumberAt('calc(100% - 4px)', 13, -1), { text: 'calc(100% - 3px)', caret: 13 });
    same('nothing to step', stepNumberAt('none', 2, 1), null);
    same('nothing to step in an empty field', stepNumberAt('', 0, 1), null);
  });

  test('the caret, against a real DOM', () => {
    const field = document.createElement('div');
    field.id = 'f';
    field.contentEditable = 'true';
    document.body.appendChild(field);

    const CHIP = '\u0000';
    const chip = '<span data-chip="1" contenteditable="false">space-1</span>';
    const paint = (text: string) => {
      field.innerHTML = text.split(CHIP).map(highlightCss).join(chip);
    };

    paint('clamp(1rem, 2.5vw, 3rem)');
    for (const at of [0, 1, 6, 12, 15, 24]) {
      setCaretOffset(field, at);
      same(`caret ${at} survives the spans`, caretOffset(field), at);
    }
    paint(`calc(${CHIP} + 16px)`);
    for (const at of [0, 5, 6, 9, 13]) {
      setCaretOffset(field, at);
      same(`caret ${at} survives the chip`, caretOffset(field), at);
    }
    expect(field.querySelectorAll('[data-chip]').length === 1, 'the chip is still one element').toBe(true);

    field.remove();
  });
});
