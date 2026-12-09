// @vitest-environment node
import { arrayItems, arrayText, blankLike, itemLabel, moveItem } from '../../electron-renderer/component-model/arrayValue.js';
const texts = (src: string) => (arrayItems(src) ?? []).map((i) => i.text);

describe('array-value — a list, and what is not one', () => {
  describe('what a list can show', () => {
    test('a list of words', () => expect(texts('["Designer", "Developer"]').join()).toBe('Designer,Developer'));
    test('written with single quotes', () => expect(texts("['a', 'b']").join()).toBe('a,b'));
    test('numbers', () => expect(texts('[1, 2.5, -3]').join()).toBe('1,2.5,-3'));
    test('one item', () => expect(texts('["only"]').join()).toBe('only'));
    test('an empty list is a list, not a refusal', () => {
      expect(Array.isArray(arrayItems('[]'))).toBe(true);
      expect(arrayItems('[]')!.length).toBe(0);
    });
    test('laid out across lines', () => expect(texts('[\n  "a",\n  "b",\n]').join()).toBe('a,b'));
    test('with a trailing comma', () => expect(texts('["a", "b",]').join()).toBe('a,b'));
    test('a comma inside an item is part of it', () => expect(texts('["Smith, Jane", "b"]').join()).toBe('Smith, Jane,b'));
    test('and an escaped quote', () => expect(texts('["say \\"hi\\"", "b"]').join()).toBe('say "hi",b'));
    test('a backtick with nothing in it is a word', () => expect(texts('[`a`, `b`]').join()).toBe('a,b'));
  });

  describe('what it cannot show', () => {
    const refuses = (src: string) => expect(arrayItems(src)).toBeNull();
    test('a name standing for a list', () => refuses('jobs'));
    test('a spread', () => refuses('[...defaults, "other"]'));
    test('an object that names things instead of saying them', () => refuses('[{ value, label }]'));
    test('an object with a call in it', () => refuses('[{ value: "a", label: pretty(a) }]'));
    test('an object inside an object', () => refuses('[{ value: { deep: 1 } }]'));
    test('an item that is a name', () => refuses('["a", other]'));
    test('a call', () => refuses('[items.map((i) => i.name)]'));
    test('a template with a hole in it', () => refuses('[`${prefix} one`]'));
    test('a list of lists', () => refuses('[["a"], ["b"]]'));
    test('a hole', () => refuses('["a", , "b"]'));
    test('an unclosed array', () => refuses('["a"'));
    test('nothing at all', () => refuses(''));
    test('a value that is not an array', () => refuses('"a"'));
  });

  describe('an item with more than one thing in it', () => {
    const items = arrayItems('[{ value: "us", label: "United States" }, { value: "ca", label: "Canada" }]');
    test('an object per item is a list of rows', () => expect(items?.length).toBe(2));
    test('with its fields, in the order they were written', () => {
      const fields = items?.[0].fields;
      if (!Array.isArray(fields)) throw new Error('expected object item');
      expect(fields.map((f) => `${f.key}=${f.text}`).join()).toBe('value=us,label=United States');
    });
    test('a row is named by the field a person reads', () => expect(itemLabel(items![0])).toBe('United States'));
    test('and it goes back as it came', () =>
      expect(arrayText(items)).toBe('[{ value: "us", label: "United States" }, { value: "ca", label: "Canada" }]'));

    test('a quoted key keeps its quotes', () => {
      const quoted = arrayItems("[{ 'value': 1, name: 'One' }]");
      expect(arrayText(quoted)).toBe("[{ 'value': 1, name: 'One' }]");
    });
    test('and a number value stays a number', () => {
      const numbered = arrayItems("[{ 'value': 1, name: 'One' }]");
      const fields = numbered?.[0].fields;
      if (!Array.isArray(fields)) throw new Error('expected object item');
      expect(fields[0].quote).toBeNull();
    });
    test('an object with nothing to read by falls back to its first field', () =>
      expect(itemLabel(arrayItems('[{ id: "x-1" }]')![0])).toBe('x-1'));
    test('a word names itself', () => expect(itemLabel({ text: 'Designer', quote: '"' })).toBe('Designer'));
  });

  describe('a new item takes the shape of the list', () => {
    const shaped = blankLike(arrayItems('[{ value: "us", label: "United States" }]'));
    test('shaped like the list', () => expect(shaped.fields?.map((f) => f.key).join()).toBe('value,label'));
    test('with nothing in it yet', () => expect(shaped.fields?.every((f) => f.text === '')).toBe(true));
    test('and in a list of words it is a word', () => expect(blankLike(arrayItems('["a"]')).text).toBe(''));
    test('an empty list starts with a word', () => expect(blankLike([]).text).toBe(''));
  });

  describe('putting it back', () => {
    test('a list comes back as it went in', () => expect(arrayText(arrayItems('["a", "b"]'))).toBe('["a", "b"]'));
    test('in the quote the file used', () => expect(arrayText(arrayItems("['a', 'b']"))).toBe("['a', 'b']"));
    test('numbers stay numbers', () => expect(arrayText(arrayItems('[1, 2]'))).toBe('[1, 2]'));
    test('an empty list writes as one', () => expect(arrayText([])).toBe('[]'));
    test('a quote inside an item is escaped', () =>
      expect(arrayText([{ text: 'say "hi"', quote: '"' }])).toBe('["say \\"hi\\""]'));
    test('and what comes back reads the same again', () =>
      expect(texts(arrayText([{ text: 'say "hi"', quote: '"' }])).join()).toBe('say "hi"'));
    test('a new item takes the list\'s own quote', () =>
      expect(arrayText([...arrayItems("['a']")!, { text: 'b', quote: "'" }])).toBe("['a', 'b']"));
  });

  describe('moving one', () => {
    const abc = arrayItems('["a", "b", "c"]')!;
    const order = (from: number, to: number) => moveItem(abc, from, to).map((i) => i.text).join();
    test('to the end', () => expect(order(0, 3)).toBe('b,c,a'));
    test('to the middle', () => expect(order(0, 2)).toBe('b,a,c'));
    test('backwards', () => expect(order(2, 0)).toBe('c,a,b'));
    test('into the gap it already fills changes nothing', () => expect(order(1, 1)).toBe('a,b,c'));
    test('and neither does the gap just after it', () => expect(order(1, 2)).toBe('a,b,c'));
    test('a row that is not there changes nothing', () => expect(order(9, 0)).toBe('a,b,c'));
    test('a gap past the end is the end', () => expect(order(0, 99)).toBe('b,c,a'));
    test('the list it was given is not touched', () => expect(abc.map((i) => i.text).join()).toBe('a,b,c'));
  });
});
