// @vitest-environment node
import { fluidCheck, resolveValue } from '../../electron-renderer/primitives/tokens/fluid.js';

const fluid = (min: string | number, max: string | number, vpMin: string | number = 320, vpMax: string | number = 1440) =>
  `clamp(${min} / 16 * 1rem, ((${min} - ((${max} - ${min}) / (${vpMax} - ${vpMin}) * ${vpMin})) / 16 * 1rem + ((${max} - ${min}) / (${vpMax} - ${vpMin})) * 100vw), ${max} / 16 * 1rem)`;

describe('fluid — fluid type, and what it costs a reader who zooms', () => {
  describe('WCAG 1.4.4 ratio checks', () => {
    test('a gentle scale is fine', () => expect(fluidCheck(fluid(64, 112))!.status).toBe('ok'));
    test('exactly 2.5x is still fine', () => expect(fluidCheck(fluid(16, 40))!.status).toBe('ok'));
    test('a hair over is an error', () => expect(fluidCheck(fluid(16, 41))!.status).toBe('error'));
    test('a 4x scale is an error', () => expect(fluidCheck(fluid(16, 64))!.status).toBe('error'));
    test('the site margin in the framework is one', () => expect(fluidCheck(fluid(16, 48))!.status).toBe('error'));
    test('its gutter is not', () => expect(fluidCheck(fluid(16, 32))!.status).toBe('ok'));
  });

  describe('rem in the linear term', () => {
    test('a value with no rem part is a warning', () =>
      expect(fluidCheck('clamp(1rem, 0rem + 2vw, 2rem)')!.status).toBe('warning'));
    test('one that shrinks as the root grows is too', () =>
      expect(fluidCheck('clamp(1rem, -0.5rem + 3vw, 2rem)')!.status).toBe('warning'));
    test('the error wins over the warning', () =>
      expect(fluidCheck('clamp(1rem, -1rem + 8vw, 4rem)')!.status).toBe('error'));
  });

  describe('reading, not guessing', () => {
    test('px and rem measure the same thing', () =>
      expect(fluidCheck('clamp(16px, 0.5rem + 2vw, 48px)')!.status).toBe('error'));
    test('an inverted pair is judged on its real ratio', () =>
      expect(fluidCheck('clamp(4rem, 1rem + 2vw, 1rem)')!.status).toBe('error'));
    test('a clamp with no viewport term is not fluid', () =>
      expect(fluidCheck('clamp(1rem, 1.5rem, 2rem)')).toBeNull());
    test('a plain value is not fluid', () => expect(fluidCheck('2rem')).toBeNull());
    test('an unreadable expression is left alone', () =>
      expect(fluidCheck('clamp(1rem, min(2rem, 3vw), 4rem)')).toBeNull());
    test('a viewport range of zero is left alone', () =>
      expect(fluidCheck(fluid(16, 24, 320, 320))).toBeNull());
  });

  describe('resolution — the same value built out of variables', () => {
    const values = {
      '--site-margin-min': '16',
      '--site-margin-max': '48',
      '--viewport-min': '320',
      '--viewport-max': '1440',
    };
    const value = fluid('var(--site-margin-min)', 'var(--site-margin-max)', 'var(--viewport-min)', 'var(--viewport-max)');

    test('a clamp built out of variables reads the same as one written out', () =>
      expect(fluidCheck(resolveValue(value, values))!.status).toBe('error'));
    test('and raising the minimum fixes it, without touching the clamp', () =>
      expect(fluidCheck(resolveValue(value, values, { '--site-margin-min': '20' }))!.status).toBe('ok'));
    test('as does lowering the maximum', () =>
      expect(fluidCheck(resolveValue(value, values, { '--site-margin-max': '40' }))!.status).toBe('ok'));
    test('a half-typed number is not a value yet', () =>
      expect(fluidCheck(resolveValue(value, values, { '--site-margin-min': '' }))).toBeNull());
  });
});
