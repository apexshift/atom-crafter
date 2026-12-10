// @vitest-environment node
import { generateFrameworkCss, ATOM_FRAMEWORK_PRESET } from '../../electron-renderer/primitives/tokens/framework-engine.ts';
import type { FrameworkSettings } from '../../shared/frameworkSettings.ts';

describe('framework-engine', () => {
  test('colour token with all variants emits base, shades, tints, and transparent steps', () => {
    const settings: FrameworkSettings = {
      colors: [{ slug: 'primary', value: '#3B82F6', shadeCount: 3, tintCount: 3, generateTransparent: true }],
    };
    const css = generateFrameworkCss(settings);
    expect(css).toContain('--primary:');
    expect(css).toContain('--primary-d-1:');
    expect(css).toContain('--primary-d-3:');
    expect(css).toContain('--primary-l-1:');
    expect(css).toContain('--primary-l-3:');
    expect(css).toContain('--primary-10:');
    expect(css).toContain('--primary-90:');
    expect(css).not.toContain('--primary-d-4:');
    expect(css).not.toContain('--primary-l-4:');
  });

  test('colour token with variants disabled emits only the base variable', () => {
    const settings: FrameworkSettings = {
      colors: [{ slug: 'primary', value: '#3B82F6' }],
    };
    const css = generateFrameworkCss(settings);
    expect(css).toContain('--primary:');
    expect(css).not.toContain('--primary-d-');
    expect(css).not.toContain('--primary-l-');
    expect(css).not.toContain('--primary-10:');
  });

  test('fluid typography group emits clamp() values between the configured min and max', () => {
    const settings: FrameworkSettings = {
      colors: [],
      typography: [{
        namingConvention: 'text',
        steps: 'xs,s,m,l,xl',
        baseScaleIndex: 2,
        mode: 'fluid',
        ratio: 1.333,
        minSize: 16,
        maxSize: 20,
      }],
      preferences: { rootFontSize: 10, minScreenWidth: 320, maxScreenWidth: 1400, isRem: true },
    };
    const css = generateFrameworkCss(settings);
    expect(css).toContain('--text-xs:');
    expect(css).toContain('--text-m:');
    expect(css).toMatch(/--text-m:\s*clamp\(/);
    // base step: minSize=16→1.6rem, maxSize=20→2rem
    expect(css).toMatch(/--text-m:\s*clamp\(1\.6rem,/);
    expect(css).toMatch(/--text-m:.*2rem\)/);
  });

  test('fluid typography uses independent min and max ratios when both are set', () => {
    const settings: FrameworkSettings = {
      colors: [],
      typography: [{
        namingConvention: 'text',
        steps: 's,m,l',
        baseScaleIndex: 1,
        mode: 'fluid',
        minRatio: 2,
        maxRatio: 1,
        minSize: 16,
        maxSize: 20,
      }],
      preferences: { rootFontSize: 10, minScreenWidth: 320, maxScreenWidth: 1400, isRem: true },
    };
    const css = generateFrameworkCss(settings);
    // s is one step below m: min 16/2 = 8px → 0.8rem; max ratio 1 keeps 20px → 2rem
    expect(css).toMatch(/--text-s:\s*clamp\(0\.8rem,/);
    expect(css).toMatch(/--text-s:.*2rem\)/);
    // l is one step above m: min 16*2 = 32px → 3.2rem; max stays 20px → 2rem
    expect(css).toMatch(/--text-l:\s*clamp\(3\.2rem,/);
    expect(css).toMatch(/--text-l:.*2rem\)/);
  });

  test('manual typography group emits the exact authored min/max values as clamp bounds', () => {
    const settings: FrameworkSettings = {
      colors: [],
      typography: [{
        namingConvention: 'text',
        steps: 'sm,md,lg',
        baseScaleIndex: 1,
        mode: 'manual',
        manualSizes: [
          { min: 12, max: 16 },
          { min: 16, max: 20 },
          { min: 20, max: 28 },
        ],
      }],
      preferences: { rootFontSize: 16, minScreenWidth: 320, maxScreenWidth: 1400, isRem: true },
    };
    const css = generateFrameworkCss(settings);
    // 12/16 = 0.75rem, 16/16 = 1rem
    expect(css).toMatch(/--text-sm:\s*clamp\(0\.75rem,/);
    expect(css).toMatch(/--text-sm:.*1rem\)/);
    // 16/16 = 1rem, 20/16 = 1.25rem
    expect(css).toMatch(/--text-md:\s*clamp\(1rem,/);
    expect(css).toMatch(/--text-md:.*1\.25rem\)/);
  });

  test('slug deduplication resolves collisions to --slug and --slug-2', () => {
    const settings: FrameworkSettings = {
      colors: [
        { slug: 'primary', value: '#111111' },
        { slug: 'primary', value: '#222222' },
      ],
    };
    const css = generateFrameworkCss(settings);
    expect(css).toContain('--primary:');
    expect(css).toContain('--primary-2:');
  });

  test('empty settings produces valid CSS without throwing', () => {
    const css = generateFrameworkCss({ colors: [] });
    expect(css).toContain(':root {');
  });

  test('ATOM_FRAMEWORK_PRESET round-trips to a non-empty string containing --primary', () => {
    const css = generateFrameworkCss(ATOM_FRAMEWORK_PRESET);
    expect(typeof css).toBe('string');
    expect(css.length).toBeGreaterThan(0);
    expect(css).toContain('--primary');
  });
});
