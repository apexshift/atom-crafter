// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { copyClassRules } from '../../engine/css/copyClassRules.ts';

const renames = new Map([['atom-aaaaaa', 'atom-bbbbbb']]);

describe('copyClassRules', () => {
  test('copies a root rule directly after the original', () => {
    const css = '.atom-aaaaaa { color: red; }\n.other { color: blue; }';
    expect(copyClassRules(css, renames)).toBe(
      '.atom-aaaaaa { color: red; }\n.atom-bbbbbb { color: red; }\n.other { color: blue; }',
    );
  });

  test('keeps states and pseudo-elements', () => {
    const out = copyClassRules('.atom-aaaaaa:hover { color: red; }\n.atom-aaaaaa::before { content: ""; }', renames);
    expect(out).toContain('.atom-bbbbbb:hover { color: red; }');
    expect(out).toContain('.atom-bbbbbb::before { content: ""; }');
  });

  test('copies inside @media and @container, in the same block', () => {
    const css = '@media (min-width: 40rem) { .atom-aaaaaa { color: red; } }\n@container card (width > 20rem) { .atom-aaaaaa { gap: 1rem; } }';
    expect(copyClassRules(css, renames)).toBe(
      '@media (min-width: 40rem) { .atom-aaaaaa { color: red; } .atom-bbbbbb { color: red; } }\n' +
        '@container card (width > 20rem) { .atom-aaaaaa { gap: 1rem; } .atom-bbbbbb { gap: 1rem; } }',
    );
  });

  test('copies a nested rule once, with its children renamed', () => {
    const out = copyClassRules('.atom-aaaaaa { color: red; &:hover { color: blue; } .atom-aaaaaa + & { margin: 0; } }', renames);
    expect(out).toBe(
      '.atom-aaaaaa { color: red; &:hover { color: blue; } .atom-aaaaaa + & { margin: 0; } }\n' +
        '.atom-bbbbbb { color: red; &:hover { color: blue; } .atom-bbbbbb + & { margin: 0; } }',
    );
  });

  test('copies only the selectors in a list that name the class', () => {
    expect(copyClassRules('.card, .atom-aaaaaa > span { color: red; }', renames)).toBe(
      '.card, .atom-aaaaaa > span { color: red; }\n.atom-bbbbbb > span { color: red; }',
    );
  });

  test('leaves a class that only starts with the same name alone', () => {
    const css = '.atom-aaaaaa-x { color: red; }';
    expect(copyClassRules(css, renames)).toBe(css);
  });

  test('returns unparseable CSS unchanged', () => {
    expect(copyClassRules('}{', renames)).toBe('}{');
  });

  test('returns the text unchanged when there is nothing to rename', () => {
    const css = '.atom-aaaaaa { color: red; }';
    expect(copyClassRules(css, new Map())).toBe(css);
  });
});
