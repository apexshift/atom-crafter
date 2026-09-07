// Resolving a colour against the element it applies to.
// Ported from test/computed-color.js — needsPage in Vitest; the colour probe
// needs a real browser (jsdom does not compute colours).

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { needsPage } from '../src/style-panel/lib/computed-color.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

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
      check(`asks the page about "${value}"`, needsPage(value), value);
    }
    for (const value of ['#c6fb50', 'rgb(1 2 3)', 'transparent', 'hsl(120 50% 50%)', '', '   ']) {
      check(`answers "${value}" itself`, !needsPage(value), value);
    }
  });

  test('the app still asks when nothing is selected', () => {
    const preload = fs.readFileSync(path.join(__dirname, '..', 'electron', 'preload.js'), 'utf8');
    check(
      'with no element named, the page answers about itself',
      /const host = els\[0\] \|\| document\.documentElement;/.test(preload),
      'a value with nothing selected gets no answer at all'
    );
    const lib = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'style-panel', 'lib', 'computed-color.ts'),
      'utf8'
    );
    check(
      'and the app asks even with nothing selected',
      /function pathOfSelection\(\): string \{/.test(lib) &&
        !/if \(!path\) \{[\s\S]{0,80}setResolved\(null\)/.test(lib),
      'the ask is abandoned when nothing is selected'
    );
  });

  test.skip('colour probe — needs Electron; jsdom does not compute colours');
});
