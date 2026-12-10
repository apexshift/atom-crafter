// @vitest-environment node
// The declaration lint, on the real trees (#149). The scanner's own rules are
// tested against fixture source in declaration-lint.test.ts; this is the test
// with teeth — it fails the build when an app-wide keydown listener anywhere in
// src/ or electron/ has nothing saying what its binding is.
//
// There is deliberately no baseline of pre-existing sites (ADR-0005): a
// checked-in allowlist is a second source of truth that rots, and a listener
// nobody classified is exactly how this problem accumulated.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { scanDeclarations, type DeclarationProblem } from '../../electron-renderer/shortcuts/declarationLint';
import { walkFiles } from '../walkFiles';

const REPO = path.join(__dirname, '..', '..');

/** The two trees the lint scans, and what counts as source in each — ADR-0005. */
const TREES: readonly { dir: string; source: RegExp }[] = [
  { dir: 'electron-renderer', source: /\.(js|jsx|ts|tsx)$/ },
  { dir: 'electron-main', source: /\.(js|ts)$/ },
];

function sourceFiles(): string[] {
  return TREES.flatMap(({ dir, source }) =>
    walkFiles(path.join(REPO, dir), (n) => source.test(n)).map((f) => path.relative(REPO, f).split(path.sep).join('/'))
  ).sort();
}

/**
 * One line per problem. The failure message is the deliverable, so the problems
 * are compared as formatted lines rather than as objects: the assertion's own
 * diff is then the worklist, instead of an object dump printed beside it.
 */
function line(problem: DeclarationProblem): string {
  return `${problem.path}:${problem.line} — ${problem.kind}: ${problem.message}`;
}

describe('declaration lint — the real electron-renderer/ and electron-main/ trees', () => {
  test('every app-wide keydown listener declares what its binding is', () => {
    const problems = sourceFiles().flatMap((file) =>
      scanDeclarations(file, fs.readFileSync(path.join(REPO, file), 'utf8'))
    );
    expect(problems.map(line)).toEqual([]);
  });

  // A walker that quietly found nothing would make the check above pass while
  // checking nothing, which is the failure mode the lint exists to rule out.
  test('the sweep reaches both trees, and the whole of each', () => {
    const files = sourceFiles();
    expect(files).toContain('electron-main/preload.ts');
    expect(files).toContain('electron-renderer/app/App.tsx');
    // Nested, so a walk that stops at a tree's top level is caught.
    expect(files).toContain('electron-renderer/features/style-panel/components/ColorPicker.tsx');
    expect(files.filter((f) => f.startsWith('electron-renderer/')).length).toBeGreaterThan(100);
    expect(files.filter((f) => f.startsWith('electron-main/')).length).toBeGreaterThan(20);
  });
});
