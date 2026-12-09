// @vitest-environment node
import { keepsSlot } from '../../electron-renderer/component-model/slotAttr.js';

const wrapper = { kind: 'component', name: 'ContentWrapper' };
const definition = { name: 'ContentWrapper', slots: ['default', 'column2'] };

describe('slot-move — a slot= after the thing carrying it has moved', () => {
  describe('where it still means something', () => {
    test('inside the component whose slot it names, it stays', () =>
      expect(keepsSlot({ slotName: 'column2', host: wrapper, definition })).toBe(true));
    test('and inside another component that has the same slot', () =>
      expect(keepsSlot({
        slotName: 'column2',
        host: { kind: 'component', name: 'Split' },
        definition: { slots: ['column2'] },
      })).toBe(true));
  });

  describe('and where it does not', () => {
    test('dragged out into the open, it goes', () =>
      expect(keepsSlot({ slotName: 'column2', host: null, definition: null })).toBe(false));
    test('and into a component with no such slot', () =>
      expect(keepsSlot({
        slotName: 'column2',
        host: { kind: 'component', name: 'Card' },
        definition: { slots: ['default'] },
      })).toBe(false));
    test('a component with no slots at all is no different', () =>
      expect(keepsSlot({
        slotName: 'column2',
        host: { kind: 'component', name: 'Img' },
        definition: { slots: [] },
      })).toBe(false));
  });

  describe('and where it cannot be said', () => {
    test('a component this project never scanned keeps it', () =>
      expect(keepsSlot({
        slotName: 'column2',
        host: { kind: 'component', name: 'FromAPackage' },
        definition: null,
      })).toBe(true));
    test('and a node asking for nothing has nothing to lose', () =>
      expect(keepsSlot({ slotName: null, host: null, definition: null })).toBe(true));
    test('nor does one asking in code, whose value this cannot read', () =>
      expect(keepsSlot({ slotName: '', host: null, definition: null })).toBe(true));
  });
});
