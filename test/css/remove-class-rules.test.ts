// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { removeClassRules } from '../../engine/css/removeClassRules.ts';

const remove = (css: string, ...names: string[]) => removeClassRules(css, new Set(names.length ? names : ['ace-k3f9q28b']));

describe('removeClassRules', () => {
  test('removes the plain rule, its states and pseudo-elements, and the copy inside @media', () => {
    const css = [
      'h1 { margin: 0; }',
      '.ace-k3f9q28b { color: red; }',
      '.ace-k3f9q28b:hover { color: blue; }',
      '.ace-k3f9q28b::before { content: ""; }',
      '.ace-k3f9q28b:nth-child(2) { color: green; }',
      '@media (min-width: 40rem) { .ace-k3f9q28b { color: pink; } }',
      '.card { padding: 1rem; }',
    ].join('\n');
    expect(remove(css)).toBe('h1 { margin: 0; }\n.card { padding: 1rem; }');
  });

  test('keeps an at-rule that still holds other rules', () => {
    expect(remove('@media (min-width: 40rem) { .ace-k3f9q28b { a: 1; } .card { a: 2; } }')).toBe(
      '@media (min-width: 40rem) { .card { a: 2; } }',
    );
  });

  test('drops nested at-rules left empty', () => {
    expect(remove('a { b: 1; }\n@layer base { @media print { .ace-k3f9q28b { a: 1; } } }')).toBe('a { b: 1; }');
  });

  test('removes nested rules with the rule that holds them', () => {
    expect(remove('.ace-k3f9q28b { a: 1; &:hover { a: 2; } }\np { a: 3; }')).toBe('p { a: 3; }');
  });

  test('takes only the class out of a selector list', () => {
    expect(remove('.ace-k3f9q28b, .card { a: 1; }')).toBe('.card { a: 1; }');
  });

  test('leaves selectors that name the class with something else', () => {
    const css = '.card .ace-k3f9q28b { a: 1; }\n.ace-k3f9q28b.big { a: 2; }\nli:not(.ace-k3f9q28b) { a: 3; }\n.ace-k3f9q28bx { a: 4; }';
    expect(remove(css)).toBe(css);
  });

  test('removes several classes at once', () => {
    expect(remove('.ace-aaaaa1rt { a: 1; }\n.ace-bbbbb2i2 { a: 2; }\np { a: 3; }', 'ace-aaaaa1rt', 'ace-bbbbb2i2')).toBe('p { a: 3; }');
  });

  test('returns the same text when nothing matches or the CSS does not parse', () => {
    const css = '.card { a: 1; }';
    expect(remove(css)).toBe(css);
    expect(remove('.ace-k3f9q28b { a: 1')).toBe('.ace-k3f9q28b { a: 1');
  });
});
