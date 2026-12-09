// @vitest-environment node
import { insertBinding, replacesWholeValue } from '../../electron-renderer/features/style-panel/lib/insert-binding.js';
// Loose wrapper used only for the "missing value does not throw" tests.
function insertBindingLoose(v: string | undefined, binding: string, caret: number | null): string {
  return insertBinding(v ?? '', binding, caret);
}

const V = 'var(--brand)';

describe('insert-binding — where a picked variable goes in the field', () => {
  describe('values a variable simply replaces', () => {
    test('a plain length is replaced', () => expect(replacesWholeValue('2rem')).toBe(true));
    test('a keyword is', () => expect(replacesWholeValue('auto')).toBe(true));
    test('a hex colour is', () => expect(replacesWholeValue('#ff0000')).toBe(true));
    test('an empty field is', () => expect(replacesWholeValue('')).toBe(true));
    test('a value that is already a variable is', () => expect(replacesWholeValue('var(--old)')).toBe(true));
    test('including one with a fallback', () => expect(replacesWholeValue('var(--old, 10px)')).toBe(true));
    test('and a plain value with !important is', () => expect(replacesWholeValue('2rem !important')).toBe(true));

    test('replacing gives just the variable', () => expect(insertBinding('2rem', V, 3)).toBe(V));
    test('a swap gives just the new one', () => expect(insertBinding('var(--old)', V, 5)).toBe(V));
    test('!important survives a replacement', () =>
      expect(insertBinding('2rem !important', V, 2)).toBe('var(--brand) !important'));
  });

  describe('values with something to lose', () => {
    test('a calc is not replaced', () => expect(replacesWholeValue('calc(100% - 2rem)')).toBe(false));
    test('nor a clamp', () => expect(replacesWholeValue('clamp(1rem, 2vw, 3rem)')).toBe(false));
    test('nor a color-mix', () => expect(replacesWholeValue('color-mix(in srgb, red, blue)')).toBe(false));
    test('nor a multi-part value', () => expect(replacesWholeValue('1px solid red')).toBe(false));
    test('nor a calc with !important', () => expect(replacesWholeValue('calc(100% - 2rem) !important')).toBe(false));

    test('the variable lands at the caret', () => {
      const at = 'calc(100% - '.length;
      expect(insertBinding('calc(100% - 2rem)', V, at)).toBe('calc(100% - var(--brand)2rem)');
    });
    test('and the calc is still there', () => {
      const at = 'calc(100% - '.length;
      const out = insertBinding('calc(100% - 2rem)', V, at);
      expect(out.startsWith('calc(')).toBe(true);
      expect(out.endsWith(')')).toBe(true);
    });
    test('a shorthand keeps its other parts', () =>
      expect(insertBinding('1px solid red', V, '1px solid '.length)).toBe('1px solid var(--brand)red'));
  });

  describe('the caret inside a variable that is already there', () => {
    test('a caret inside a variable swaps it', () => {
      const out = insertBinding('calc(var(--old) + 10px)', V, 'calc(var(--o'.length);
      expect(out).toBe('calc(var(--brand) + 10px)');
    });
    test('rather than nesting one inside it', () => {
      const out = insertBinding('calc(var(--old) + 10px)', V, 'calc(var(--o'.length);
      expect(out).not.toContain('var(var(');
    });
    test('the edge of a variable counts as inside it', () =>
      expect(insertBinding('calc(var(--old) + 1px)', V, 'calc('.length)).toBe('calc(var(--brand) + 1px)'));
  });

  describe('no caret to work from', () => {
    test('with no caret an existing variable is swapped', () =>
      expect(insertBinding('calc(var(--old) + 1px)', V, null)).toBe('calc(var(--brand) + 1px)'));
    test('and with nothing to swap the expression survives', () =>
      expect(insertBinding('calc(100% - 2rem)', V, null)).toBe(`calc(100% - 2rem)${V}`));
    test('the reported case is not wiped', () =>
      expect(insertBinding('calc(2rem + )', V, null)).toMatch(/^calc\(2rem \+ \)/));
  });

  describe('carets that are out of range', () => {
    test('a caret past the end lands at the end', () =>
      expect(insertBinding('calc(1px + 2px)', V, 999)).toBe(`calc(1px + 2px)${V}`));
    test('a negative caret lands at the start', () =>
      expect(insertBinding('calc(1px + 2px)', V, -5)).toBe(`${V}calc(1px + 2px)`));
    test('and a missing value does not throw', () =>
      expect(insertBindingLoose(undefined, V, 0)).toBe(V));
  });
});
