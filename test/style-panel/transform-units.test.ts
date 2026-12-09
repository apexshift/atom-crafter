// @vitest-environment node
import {
  IDENTITY,
  blankTransform,
  retypeTransform,
  parseTransforms,
  serializeTransforms,
} from '../../electron-renderer/features/style-panel/lib/transform.js';

describe('transform-units — what unit a move is written in', () => {
  describe('where a move starts', () => {
    test('a move starts in rem', () => expect(IDENTITY.move).toBe('0rem'));
    test('a new layer is three rem axes', () =>
      expect(blankTransform('move')).toEqual({ type: 'move', x: '0rem', y: '0rem', z: '0rem' }));
    test('and switching a layer to Move resets it to rem', () => expect(retypeTransform('move').x).toBe('0rem'));
    test('scale is still a bare number', () => expect(IDENTITY.scale).toBe('1'));
    test('rotate is still degrees', () => expect(IDENTITY.rotate).toBe('0deg'));
    test('skew too', () => expect(IDENTITY.skew).toBe('0deg'));
  });

  describe('a unit that was typed is kept', () => {
    test('a translate written in px reads back as px', () =>
      expect(parseTransforms('translate3d(12px, 0px, 0px)')[0].x).toBe('12px'));
    test('and writes back out as px', () =>
      expect(serializeTransforms(parseTransforms('translate3d(12px, 0px, 0px)'))).toMatch(/12px/));
    test('one in rem reads back as rem', () =>
      expect(parseTransforms('translate3d(4rem, 0rem, 0rem)')[0].x).toBe('4rem'));
    test('and stays rem', () =>
      expect(serializeTransforms(parseTransforms('translate3d(4rem, 0rem, 0rem)'))).toMatch(/4rem/));
    test('a mix of units survives the round trip', () => {
      const mixed = parseTransforms('translate3d(4rem, 12px, 0)');
      const out = serializeTransforms(mixed);
      expect(out).toMatch(/4rem/);
      expect(out).toMatch(/12px/);
    });
  });
});
