// @vitest-environment node
// The token lint, on the real CSS tree (#253). The linter's own rules are
// tested against fixture source in tokenLint.test.ts; this is the test
// with teeth — it fails the build when a raw primitive or old-layer token
// escapes into a component CSS file, or a semantic token lacks a light override.
//
// Structural model: test/declaration-sweep.test.ts.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { lintTokens, type Problem } from '../src/tokens/tokenLint';
import { walkFiles } from './walkFiles';

const REPO = path.join(__dirname, '..');
const SRC_CSS = path.join(REPO, 'src');

const cssFiles = () => walkFiles(SRC_CSS, (n) => n.endsWith('.css'));

function line(problem: Problem): string {
  return `${problem.filename}:${problem.line} [${problem.rule}] ${problem.message}`;
}

describe('token lint — the real src/**/*.css tree', () => {
  test('zero token violations across all CSS files', () => {
    const problems = cssFiles().flatMap((file) => {
      const relative = path.relative(REPO, file).replace(/\\/g, '/');
      return lintTokens(relative, fs.readFileSync(file, 'utf8'));
    });
    expect(problems.map(line)).toEqual([]);
  });

  // A walker that quietly found nothing would make the check above pass while
  // checking nothing — the failure mode the lint exists to prevent.
  test('the sweep reaches all CSS files, including nested ones', () => {
    const files = cssFiles();
    expect(files.some((f) => f.endsWith('src/tokens/semantic.css'))).toBe(true);
    expect(files.some((f) => f.endsWith('src/styles.css'))).toBe(true);
    // Nested component CSS is included.
    expect(files.some((f) => f.includes('style-panel/components/'))).toBe(true);
    expect(files.length).toBeGreaterThan(10);
  });
});
