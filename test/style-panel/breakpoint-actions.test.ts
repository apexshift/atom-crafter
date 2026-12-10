// Pure transforms behind the engine-backed breakpoint actions (#214).

import { describe, expect, test } from 'vitest';
import postcss from 'postcss';
import {
  countRulesInCss,
  countRulesInFile,
  cssHasStyleModel,
  readAstroModels,
  readModelFromCss,
  summarizeDeleteImpact,
  transformAstroWithModels,
  transformFileText,
  transformModelCss,
} from '../../electron-renderer/features/style-panel/breakpoints/breakpointActions.ts';
import {
  applyModelToRoot,
  emptyStyleModel,
  getModelValue,
  setModelValue,
} from '../../electron-renderer/features/style-panel/lib/style-model';
import { breakpointDefsFrom } from '../../electron-renderer/features/style-panel/lib/native-styles';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';

const DEFAULT_DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS);
import { bp } from '../helpers/breakpoints'

const BASE = bp('desktop');
const TABLET = bp('tablet');

function modelCss(setup: (model: ReturnType<typeof emptyStyleModel>) => void): string {
  const model = emptyStyleModel();
  setup(model);
  const root = postcss.parse('.hand { color: green }');
  applyModelToRoot(root, model, DEFAULT_DEFS);
  return root.toString();
}

describe('transformModelCss', () => {
  test('strip removes a breakpoint tier and leaves hand-authored CSS alone', () => {
    const css = modelCss((m) => {
      setModelValue(m, '.hero', BASE, '', 'color', { value: 'red', important: false });
      setModelValue(m, '.hero', TABLET, '', 'color', { value: 'blue', important: false });
    });
    expect(countRulesInCss(css, TABLET, DEFAULT_DEFS)).toBe(1);
    const next = transformModelCss(css, { type: 'strip', breakpointId: TABLET }, DEFAULT_DEFS);
    expect(next).not.toBeNull();
    expect(countRulesInCss(next!, TABLET, DEFAULT_DEFS)).toBe(0);
    expect(getModelValue(readModelFromCss(next!, DEFAULT_DEFS)!, '.hero', BASE, '', 'color')).toEqual({
      value: 'red',
      important: false,
    });
    expect(next!).toContain('.hand { color: green }');
  });

  test('recompile after pause encodes the tier as atomcrafter-paused', () => {
    const css = modelCss((m) => {
      setModelValue(m, '.hero', TABLET, '', 'color', { value: 'blue', important: false });
    });
    const pausedDefs = breakpointDefsFrom([
      { id: bp('desktop'), label: 'Desktop', maxWidth: null, base: true },
      { id: bp('tablet'), label: 'Tablet', maxWidth: 991, paused: true },
    ]);
    const next = transformModelCss(css, { type: 'recompile' }, pausedDefs);
    expect(next).not.toBeNull();
    expect(next!).toContain('atomcrafter-paused');
    expect(next!).not.toContain('(max-width: 991px)');
    expect(getModelValue(readModelFromCss(next!, pausedDefs)!, '.hero', TABLET, '', 'color')).toEqual({
      value: 'blue',
      important: false,
    });
  });

  test('recompileWithModel after a base flip emits min-width for wider tiers', () => {
    const css = modelCss((m) => {
      setModelValue(m, '.hero', BASE, '', 'color', { value: 'red', important: false });
      setModelValue(m, '.hero', TABLET, '', 'color', { value: 'blue', important: false });
    });
    const preserved = readModelFromCss(css, DEFAULT_DEFS)!;
    const flipped = breakpointDefsFrom([
      { id: bp('desktop'), label: 'Desktop', maxWidth: null },
      { id: bp('tablet'), label: 'Tablet', maxWidth: 991 },
      { id: bp('mobile-landscape'), label: 'Mobile L', maxWidth: 767 },
      { id: bp('mobile-portrait'), label: 'Mobile P', maxWidth: 479, base: true },
    ]);
    const next = transformModelCss(css, { type: 'recompileWithModel', model: preserved }, flipped);
    expect(next).not.toBeNull();
    expect(next!).toContain('(min-width: 768px)');
    expect(next!).toContain('(min-width: 992px)');
  });

  test('returns null when there is no model block', () => {
    expect(transformModelCss('.x { color: red }', { type: 'recompile' }, DEFAULT_DEFS)).toBeNull();
    expect(cssHasStyleModel('.x { color: red }')).toBe(false);
  });
});

describe('Astro file transforms', () => {
  test('rewrites every <style> region that carries a model', () => {
    const region = modelCss((m) => {
      setModelValue(m, '.hero', TABLET, '', 'color', { value: 'blue', important: false });
    });
    const astro = `<div />\n<style>\n${region}\n</style>\n`;
    expect(countRulesInFile(astro, 'astro', TABLET, DEFAULT_DEFS)).toBe(1);
    const next = transformFileText(astro, 'astro', { type: 'strip', breakpointId: TABLET }, DEFAULT_DEFS);
    expect(next).not.toBeNull();
    expect(countRulesInFile(next!, 'astro', TABLET, DEFAULT_DEFS)).toBe(0);
    expect(next!).toContain('<div />');
  });

  test('base-flip path preserves per-region models read before the flip', () => {
    const region = modelCss((m) => {
      setModelValue(m, '.hero', TABLET, '', 'color', { value: 'blue', important: false });
    });
    const astro = `<style>${region}</style>`;
    const models = readAstroModels(astro, DEFAULT_DEFS);
    const flipped = breakpointDefsFrom([
      { id: bp('desktop'), label: 'Desktop', maxWidth: null },
      { id: bp('tablet'), label: 'Tablet', maxWidth: 991 },
      { id: bp('mobile-portrait'), label: 'Mobile P', maxWidth: 479, base: true },
    ]);
    const next = transformAstroWithModels(astro, models, flipped);
    expect(next).not.toBeNull();
    expect(next!).toContain('(min-width: 480px)');
  });
});

describe('summarizeDeleteImpact', () => {
  test('sums rules and counts only files that carry any', () => {
    expect(
      summarizeDeleteImpact([
        { path: 'a.css', rules: 2 },
        { path: 'b.css', rules: 0 },
        { path: 'c.astro', rules: 3 },
      ]),
    ).toEqual({ rules: 5, files: 2 });
  });
});
