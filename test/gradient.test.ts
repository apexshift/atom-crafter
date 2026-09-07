import { parseGradient, serializeGradient, blankGradientOf } from '../src/style-panel/lib/gradient.js';

const switchKind = (css: string, next: 'linear' | 'radial' | 'conic') => {
  const current = parseGradient(css);
  if (!current?.stops?.length) return null;
  return serializeGradient({ ...blankGradientOf(next), repeating: current.repeating, stops: current.stops });
};

describe('gradient — keeping colours when the kind changes', () => {
  describe('the colours come along', () => {
    const css = 'linear-gradient(180deg, rgb(255, 0, 0) 0%, rgb(0, 4, 255) 100%)';

    test('switching to radial makes a radial gradient', () => expect(switchKind(css, 'radial')).toMatch(/^radial-gradient\(/));
    test('the first colour survives', () => expect(switchKind(css, 'radial')).toContain('rgb(255, 0, 0)'));
    test('the second colour survives', () => expect(switchKind(css, 'radial')).toContain('rgb(0, 4, 255)'));
    test('and their positions with them', () => {
      const radial = switchKind(css, 'radial')!;
      expect(radial).toContain('0%');
      expect(radial).toContain('100%');
    });
    test('no default colours appear', () => expect(switchKind(css, 'radial')).not.toMatch(/#000000|#ffffff/));
    test('the same holds for conic', () => {
      const conic = switchKind(css, 'conic')!;
      expect(conic).toMatch(/^conic-gradient\(/);
      expect(conic).toContain('rgb(0, 4, 255)');
    });
    test('switching back gives the colours again', () => {
      const radial = switchKind(css, 'radial')!;
      expect(switchKind(radial, 'linear')).toBe('linear-gradient(rgb(255, 0, 0) 0%, rgb(0, 4, 255) 100%)');
    });
  });

  describe('more than two stops', () => {
    const css = 'linear-gradient(90deg, red 0%, yellow 40%, green 60%, blue 100%)';
    test('all colours survive the switch', () => {
      const radial = switchKind(css, 'radial')!;
      for (const c of ['red', 'yellow', 'green', 'blue']) expect(radial).toContain(c);
    });
    test('and stays in order', () => {
      const radial = switchKind(css, 'radial')!;
      expect(radial.indexOf('yellow')).toBeLessThan(radial.indexOf('green'));
    });
    test('with every stop kept', () => {
      const radial = switchKind(css, 'radial')!;
      expect(parseGradient(radial)!.stops.length).toBe(4);
    });
  });

  describe('the geometry does not come along', () => {
    test('an angle is not carried onto a radial gradient', () => expect(switchKind('linear-gradient(45deg, red, blue)', 'radial')).not.toContain('45deg'));
    test('and the result parses back', () => expect(parseGradient(switchKind('linear-gradient(45deg, red, blue)', 'radial')!)).toBeTruthy());
    test('a centre is not carried onto a linear gradient', () => expect(switchKind('radial-gradient(circle at 20% 30%, red, blue)', 'linear')).not.toContain('20%'));
    test('nor is the shape', () => expect(switchKind('radial-gradient(circle at 20% 30%, red, blue)', 'linear')).not.toContain('circle'));
    test('but the colours still are', () => {
      const linear = switchKind('radial-gradient(circle at 20% 30%, red, blue)', 'linear')!;
      expect(linear).toContain('red');
      expect(linear).toContain('blue');
    });
  });

  describe('repeating is about the stops, so it does carry', () => {
    test('a repeating gradient stays repeating', () =>
      expect(switchKind('repeating-linear-gradient(90deg, red 0%, blue 20%)', 'radial')).toMatch(/^repeating-radial-gradient\(/));
    test('and a plain one stays plain', () =>
      expect(switchKind('linear-gradient(90deg, red, blue)', 'radial')).not.toMatch(/^repeating-/));
  });

  describe('nothing to carry', () => {
    test('an unparseable gradient carries nothing', () => expect(switchKind('url(photo.png)', 'radial')).toBeNull());
    test('and so does nonsense', () => expect(switchKind('not a gradient at all', 'radial')).toBeNull());
  });

  describe('a blank gradient is blank', () => {
    const b = blankGradientOf('radial');
    test('a blank gradient has the kind asked for', () => expect(b.type).toBe('radial'));
    test('and no geometry at all', () => {
      expect(b.angle).toBeFalsy();
      expect(b.shape).toBeFalsy();
      expect(b.size).toBeFalsy();
    });
    test('and no colours', () => expect(b.stops.length).toBe(0));
    test('and is not repeating', () => expect(b.repeating).toBe(false));
  });

  describe('the editor must be able to read what it writes', () => {
    test('a gradient the editor writes can be read back', () => {
      const written = switchKind('linear-gradient(45deg, red 0%, blue 100%)', 'radial')!;
      expect(parseGradient(written)).toBeTruthy();
    });
    test('with both stops', () => {
      const written = switchKind('linear-gradient(45deg, red 0%, blue 100%)', 'radial')!;
      expect(parseGradient(written)?.stops.length).toBe(2);
    });
    test('and no stop mistaken for geometry', () => {
      const written = switchKind('linear-gradient(45deg, red 0%, blue 100%)', 'radial')!;
      const reparsed = parseGradient(written)!;
      expect(reparsed.shape).toBeFalsy();
      expect(reparsed.size).toBeFalsy();
    });
    test('a shape is still a prelude', () => expect(parseGradient('radial-gradient(circle, red, blue)')?.shape).toBe('circle'));
    test('a size keyword with a centre still is', () => {
      const sized = parseGradient('radial-gradient(farthest-corner at 20% 30%, red, blue)')!;
      expect(sized?.size).toBe('farthest-corner');
    });
    test('and the centre is read', () => {
      const sized = parseGradient('radial-gradient(farthest-corner at 20% 30%, red, blue)')!;
      expect(sized.posX).toBe('20%');
      expect(sized.posY).toBe('30%');
    });
    test('an explicit size still is', () => expect(parseGradient('radial-gradient(20px 40px, red, blue)')?.size).toBe('20px 40px'));
    test('and it keeps both stops', () => expect(parseGradient('radial-gradient(20px 40px, red, blue)')?.stops.length).toBe(2));
  });
});
