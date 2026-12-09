// @vitest-environment node
import type { PropValue } from '../../electron-renderer/page/pageModel';
import { withClass, hasClass, type ClassPropWrite } from '../../electron-renderer/class/classAttr';

const expr = (value: string): PropValue => ({ type: 'expr', value });
const str = (value: string): PropValue => ({ type: 'string', value });

function write(props: Record<string, PropValue | undefined> | null | undefined, name: string): ClassPropWrite {
  const result = withClass(props, name);
  if (!result) throw new Error(`expected withClass(${JSON.stringify(props)}, ${name}) to write`);
  return result;
}

describe('class-attr — putting a typed class on the element', () => {
  describe('a plain class', () => {
    test('an element with no classes gets one', () => expect(write({}, 'hero').value.value).toBe('hero'));
    test('under the plain attribute', () => expect(write({}, 'hero').key).toBe('class'));
    test('an element with classes keeps them', () =>
      expect(write({ class: str('card is-wide') }, 'hero').value.value).toBe('card is-wide hero'));
    test('a class it already has is not added twice', () => expect(withClass({ class: str('card') }, 'card')).toBeNull());
    test('and is reported as already there', () => expect(hasClass({ class: str('card') }, 'card')).toBe(true));
  });

  describe('class:list', () => {
    const oneLine = { 'class:list': expr('["card", isWide && "is-wide"]') };

    test('a list on one line grows on that line', () =>
      expect(write(oneLine, 'hero').value.value).toBe('["card", isWide && "is-wide", "hero"]'));
    test('and stays a list', () => expect(write(oneLine, 'hero').key).toBe('class:list'));
    test('a class already in the list is not added again', () => expect(withClass(oneLine, 'card')).toBeNull());
    test('an empty list still takes one', () =>
      expect(write({ 'class:list': expr('[]') }, 'hero').value.value).toBe('["hero"]'));
    test('a list that is not written as a list is wrapped in one', () =>
      expect(write({ 'class:list': expr('props.classes') }, 'hero').value.value).toBe('[props.classes, "hero"]'));

    describe('a list broken over lines', () => {
      const multi = { 'class:list': expr(`[\n        "section",\n        padClass("top", paddingTop),\n        className,\n      ]`) };
      const grown = String(write(multi, 'hero').value.value);
      test('gets its own line', () => expect(grown).toMatch(/\n\s+"hero",\n/));
      test('indented like the entries above it', () =>
        expect(grown.split('\n').find((l: string) => l.includes('"hero"'))).toBe('        "hero",'));
      test('with the list still closed', () => expect(grown.trim().endsWith(']')).toBe(true));
      test('and everything that was in it still in it', () => expect(grown).toMatch(/"section"[\s\S]*className/));
    });
  });

  describe('class as an expression', () => {
    test('a template literal grows by one word', () =>
      expect(write({ class: expr('`card ${size}`') }, 'hero').value.value).toBe('`card ${size} hero`'));
    test('a word already in it is not repeated', () =>
      expect(withClass({ class: expr('`card ${size}`') }, 'card')).toBeNull());
    test('a hole is not read as a name', () =>
      expect(hasClass({ class: expr('`card ${size}`') }, 'size')).toBe(false));
    test('an expression nobody can read is refused', () =>
      expect(withClass({ class: expr('cx(base, extra)') }, 'hero')).toBeNull());
    test('a name with a space in it is refused', () => expect(withClass({}, 'a b')).toBeNull());
  });
});
