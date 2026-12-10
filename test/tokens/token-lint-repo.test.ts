// @vitest-environment node
// The token lint, on the real CSS tree (#253). The linter's own rules are
// tested against fixture source in tokenLint.test.ts; this is the test
// with teeth — it fails the build when a raw primitive or old-layer token
// escapes into a component CSS file, or a semantic token lacks a light override.
//
// Structural model: test/shortcuts/declaration-sweep.test.ts.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { lintScalePx, lintWidgetTokens, lintTokens, lintTsxColors, type Problem } from '../../electron-renderer/tokens/tokenLint';
import baseline from '../../electron-renderer/tokens/rawColorBaseline.json';
import scalePxBaseline from '../../electron-renderer/tokens/rawScalePxBaseline.json';
import { walkFiles } from '../walkFiles';

const REPO = path.join(__dirname, '..', '..');
const SRC_CSS = path.join(REPO, 'electron-renderer');

const cssFiles = () => walkFiles(SRC_CSS, (n) => n.endsWith('.css'));

function line(problem: Problem): string {
  return `${problem.filename}:${problem.line} [${problem.rule}] ${problem.message}`;
}

const tsxFiles = () =>
  walkFiles(SRC_CSS, (n) => n.endsWith('.tsx')).filter((f) => !f.includes(`${path.sep}prototypes${path.sep}`));

const tsxColorProblems = () =>
  tsxFiles().flatMap((file) => {
    const relative = path.relative(REPO, file).replace(/\\/g, '/');
    return lintTsxColors(relative, fs.readFileSync(file, 'utf8'));
  });

/** Files whose raw-colour count exceeds their entry in rawColorBaseline.json. */
function baselineRegressions(problems: Problem[], limits: Record<string, number> = baseline, noun = 'raw colours', hint = ' — use a semantic token'): string[] {
  const counts: Record<string, number> = {};
  for (const p of problems) counts[p.filename] = (counts[p.filename] ?? 0) + 1;
  return Object.entries(counts)
    .filter(([file, n]) => n > (limits[file] ?? 0))
    .map(([file, n]) => `${file}: ${n} ${noun}, baseline ${limits[file] ?? 0}${hint}`);
}

const allProblems = () =>
  cssFiles().flatMap((file) => {
    const relative = path.relative(REPO, file).replace(/\\/g, '/');
    return lintTokens(relative, fs.readFileSync(file, 'utf8'));
  });

describe('token lint — the real electron-renderer/**/*.css tree', () => {
  test('zero token violations across all CSS files', () => {
    const problems = allProblems().filter((p) => p.rule !== 'no-raw-colors');
    expect(problems.map(line)).toEqual([]);
  });

  // Ratchet (#328): legacy raw colours are recorded per file in
  // src/tokens/rawColorBaseline.json. A file may only stay at or fall below its
  // baseline; when a count falls, lower the baseline to lock it in.
  test('raw colours per file never exceed the baseline', () => {
    expect(baselineRegressions(allProblems().filter((p) => p.rule === 'no-raw-colors'))).toEqual([]);
  });

  // Ratchet (#329): the same ban and baseline file, applied to TSX outside
  // src/prototypes/. User-data colours carry a `// token-lint: user-data` marker.
  test('raw colours in TSX per file never exceed the baseline', () => {
    expect(baselineRegressions(tsxColorProblems())).toEqual([]);
  });

  // Ratchet (#330): raw px in padding, margin, gap and font-size, with its own
  // per-file baseline in src/tokens/rawScalePxBaseline.json.
  test('raw scale px per file never exceed the baseline', () => {
    const problems = cssFiles().flatMap((file) =>
      lintScalePx(path.relative(REPO, file).replace(/\\/g, '/'), fs.readFileSync(file, 'utf8')),
    );
    expect(baselineRegressions(problems, scalePxBaseline, 'raw scale px', ' — use a spacing or font-size scale token')).toEqual([]);
  });

  // #331: CSS in the shared widget directory (src/ui/) reads only its own
  // widget's component tokens. Not baselined: there is no legacy to excuse.
  test('widget stylesheets read only their own tokens', () => {
    const problems = cssFiles().flatMap((file) =>
      lintWidgetTokens(path.relative(REPO, file).replace(/\\/g, '/'), fs.readFileSync(file, 'utf8')),
    );
    expect(problems.map(line)).toEqual([]);
  });

  test('the widget rule exempts the global stylesheet and consumer CSS', () => {
    for (const file of cssFiles()) {
      const relative = path.relative(REPO, file).replace(/\\/g, '/');
      if (relative.startsWith('electron-renderer/ui/')) continue;
      expect(lintWidgetTokens(relative, 'a { color: var(--color-x); }')).toEqual([]);
    }
  });

  test('the TSX sweep reaches nested files and skips prototypes', () => {
    const files = tsxFiles().map((f) => f.split(path.sep).join('/'));
    expect(files.some((f) => f.endsWith('electron-renderer/app/App.tsx'))).toBe(true);
    expect(files.some((f) => f.includes('style-panel/components/'))).toBe(true);
    expect(files.some((f) => f.includes('/prototypes/'))).toBe(false);
  });

  // A walker that quietly found nothing would make the check above pass while
  // checking nothing — the failure mode the lint exists to prevent.
  test('the sweep reaches all CSS files, including nested ones', () => {
    const files = cssFiles().map((f) => f.split(path.sep).join('/'));
    expect(files.some((f) => f.endsWith('electron-renderer/tokens/semantic.css'))).toBe(true);
    expect(files.some((f) => f.endsWith('electron-renderer/app/styles.css'))).toBe(true);
    // Nested component CSS is included.
    expect(files.some((f) => f.includes('style-panel/components/'))).toBe(true);
    expect(files.length).toBeGreaterThan(10);
  });
});
