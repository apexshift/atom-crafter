// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { copyClassRules } from '../../engine/css/copyClassRules.ts';

const renames = new Map([['ace-aaaaa1rt', 'ace-bbbbb2i2']]);

describe('copyClassRules', () => {
  test('copies a root rule directly after the original', () => {
    const css = '.ace-aaaaa1rt { color: red; }\n.other { color: blue; }';
    expect(copyClassRules(css, renames)).toBe(
      '.ace-aaaaa1rt { color: red; }\n.ace-bbbbb2i2 { color: red; }\n.other { color: blue; }',
    );
  });

  test('keeps states and pseudo-elements', () => {
    const out = copyClassRules('.ace-aaaaa1rt:hover { color: red; }\n.ace-aaaaa1rt::before { content: ""; }', renames);
    expect(out).toContain('.ace-bbbbb2i2:hover { color: red; }');
    expect(out).toContain('.ace-bbbbb2i2::before { content: ""; }');
  });

  test('copies inside @media and @container, in the same block', () => {
    const css = '@media (min-width: 40rem) { .ace-aaaaa1rt { color: red; } }\n@container card (width > 20rem) { .ace-aaaaa1rt { gap: 1rem; } }';
    expect(copyClassRules(css, renames)).toBe(
      '@media (min-width: 40rem) { .ace-aaaaa1rt { color: red; } .ace-bbbbb2i2 { color: red; } }\n' +
        '@container card (width > 20rem) { .ace-aaaaa1rt { gap: 1rem; } .ace-bbbbb2i2 { gap: 1rem; } }',
    );
  });

  test('copies a nested rule once, with its children renamed', () => {
    const out = copyClassRules('.ace-aaaaa1rt { color: red; &:hover { color: blue; } .ace-aaaaa1rt + & { margin: 0; } }', renames);
    expect(out).toBe(
      '.ace-aaaaa1rt { color: red; &:hover { color: blue; } .ace-aaaaa1rt + & { margin: 0; } }\n' +
        '.ace-bbbbb2i2 { color: red; &:hover { color: blue; } .ace-bbbbb2i2 + & { margin: 0; } }',
    );
  });

  test('copies only the selectors in a list that name the class', () => {
    expect(copyClassRules('.card, .ace-aaaaa1rt > span { color: red; }', renames)).toBe(
      '.card, .ace-aaaaa1rt > span { color: red; }\n.ace-bbbbb2i2 > span { color: red; }',
    );
  });

  test('leaves a class that only starts with the same name alone', () => {
    const css = '.ace-aaaaa1rt-x { color: red; }';
    expect(copyClassRules(css, renames)).toBe(css);
  });

  test('returns unparseable CSS unchanged', () => {
    expect(copyClassRules('}{', renames)).toBe('}{');
  });

  test('returns the text unchanged when there is nothing to rename', () => {
    const css = '.ace-aaaaa1rt { color: red; }';
    expect(copyClassRules(css, new Map())).toBe(css);
  });
});
