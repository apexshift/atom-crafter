// Resolving a colour against the element it applies to.
// Ported from test/computed-color.js — needsPage in Vitest; the colour probe
// needs a real browser (jsdom does not compute colours).

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { needsPage } from '../../electron-renderer/features/style-panel/lib/computed-color.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
describe('computed-color — resolving a colour against the element it applies to', () => {
  test('asks the page about values it cannot answer itself', () => {
    for (const value of [
      'var(--background)',
      'color-mix(in srgb, var(--brand-500) 20%, transparent)',
      'light-dark(#fff, #000)',
      'currentcolor',
      '--brand-500',
      'VAR(--Background)',
    ]) {
      expect(needsPage(value), [`asks the page about "${value}"`, value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    for (const value of ['#c6fb50', 'rgb(1 2 3)', 'transparent', 'hsl(120 50% 50%)', '', '   ']) {
      expect(!needsPage(value), [`answers "${value}" itself`, value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('the app still asks when nothing is selected', () => {
    const engine = fs.readFileSync(
      path.join(__dirname, '..', '..', 'frame', 'pageQuery.ts'),
      'utf8',
    );
    expect(/const host = els\[0\] \|\| document\.documentElement;/.test(engine), ['with no element named, the page answers about itself', 'a value with nothing selected gets no answer at all'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const lib = fs.readFileSync(
      path.join(__dirname, '..', '..', 'electron-renderer', 'features', 'style-panel', 'lib', 'computed-color.ts'),
      'utf8'
    );
    expect(/function pathOfSelection\(host: HostSnapshot\): string \{/.test(lib) &&
        !/if \(!path\) \{[\s\S]{0,80}setResolved\(null\)/.test(lib), ['and the app asks even with nothing selected', 'the ask is abandoned when nothing is selected'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test.skip('colour probe — needs Electron; jsdom does not compute colours');
});
