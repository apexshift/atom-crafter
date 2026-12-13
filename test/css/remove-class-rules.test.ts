// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { removeClassRules } from '../../engine/css/removeClassRules.ts';

const remove = (css: string, ...names: string[]) => removeClassRules(css, new Set(names.length ? names : ['atom-k3f9q2']));

describe('removeClassRules', () => {
  test('removes the plain rule, its states and pseudo-elements, and the copy inside @media', () => {
    const css = [
      'h1 { margin: 0; }',
      '.atom-k3f9q2 { color: red; }',
      '.atom-k3f9q2:hover { color: blue; }',
      '.atom-k3f9q2::before { content: ""; }',
      '.atom-k3f9q2:nth-child(2) { color: green; }',
      '@media (min-width: 40rem) { .atom-k3f9q2 { color: pink; } }',
      '.card { padding: 1rem; }',
    ].join('\n');
    expect(remove(css)).toBe('h1 { margin: 0; }\n.card { padding: 1rem; }');
  });

  test('keeps an at-rule that still holds other rules', () => {
    expect(remove('@media (min-width: 40rem) { .atom-k3f9q2 { a: 1; } .card { a: 2; } }')).toBe(
      '@media (min-width: 40rem) { .card { a: 2; } }',
    );
  });

  test('drops nested at-rules left empty', () => {
    expect(remove('a { b: 1; }\n@layer base { @media print { .atom-k3f9q2 { a: 1; } } }')).toBe('a { b: 1; }');
  });

  test('removes nested rules with the rule that holds them', () => {
    expect(remove('.atom-k3f9q2 { a: 1; &:hover { a: 2; } }\np { a: 3; }')).toBe('p { a: 3; }');
  });

  test('takes only the class out of a selector list', () => {
    expect(remove('.atom-k3f9q2, .card { a: 1; }')).toBe('.card { a: 1; }');
  });

  test('leaves selectors that name the class with something else', () => {
    const css = '.card .atom-k3f9q2 { a: 1; }\n.atom-k3f9q2.big { a: 2; }\nli:not(.atom-k3f9q2) { a: 3; }\n.atom-k3f9q2x { a: 4; }';
    expect(remove(css)).toBe(css);
  });

  test('removes several classes at once', () => {
    expect(remove('.atom-aaaaaa { a: 1; }\n.atom-bbbbbb { a: 2; }\np { a: 3; }', 'atom-aaaaaa', 'atom-bbbbbb')).toBe('p { a: 3; }');
  });

  test('returns the same text when nothing matches or the CSS does not parse', () => {
    const css = '.card { a: 1; }';
    expect(remove(css)).toBe(css);
    expect(remove('.atom-k3f9q2 { a: 1')).toBe('.atom-k3f9q2 { a: 1');
  });
});
