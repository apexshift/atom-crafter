// @vitest-environment node
// The entry-or-marker rule (#336, #371) for src/. Rule logic is tested on fixtures;
// the repo test ratchets today's missing files, which may only fall.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { filesMissingCoverage } from '../src/catalogue/coverage';
import baseline from '../src/catalogue/missingExamplesBaseline.json';
import { walkFiles } from './walkFiles.js';

const SRC = path.join(__dirname, '..', 'src');

function srcFiles() {
  return walkFiles(SRC, (name) => /\.tsx?$/.test(name)).map((abs) => ({
    name: path.relative(SRC, abs),
    source: fs.readFileSync(abs, 'utf8'),
  }));
}

describe('entry-or-marker rule (fixtures)', () => {
  test('a sibling examples file satisfies it', () => {
    expect(filesMissingCoverage([{ name: 'A.tsx', source: '' }, { name: 'A.examples.tsx', source: '' }])).toEqual([]);
  });
  test('a consumer marker with a reason satisfies it', () => {
    expect(filesMissingCoverage([{ name: 'A.tsx', source: 'import x;\n// consumer: title-bar chrome\n' }])).toEqual([]);
  });
  test('a marker with no reason does not', () => {
    expect(filesMissingCoverage([{ name: 'A.tsx', source: '// consumer:  \n' }])).toEqual(['A.tsx']);
  });
  test('.ts files are subject to the rule, .d.ts files are not', () => {
    expect(
      filesMissingCoverage([
        { name: 'A.tsx', source: '' },
        { name: 'hook.ts', source: '' },
        { name: 'types.d.ts', source: '' },
        { name: 'README.md', source: '' },
      ]),
    ).toEqual(['A.tsx', 'hook.ts']);
  });
  test('a .ts file with a consumer marker is satisfied', () => {
    expect(filesMissingCoverage([{ name: 'hook.ts', source: '// consumer: used internally\n' }])).toEqual([]);
  });
  test('a sibling examples file satisfies a .ts file', () => {
    expect(filesMissingCoverage([{ name: 'hook.ts', source: '' }, { name: 'hook.examples.tsx', source: '' }])).toEqual([]);
  });
  test('an examples file for another widget does not count', () => {
    expect(filesMissingCoverage([{ name: 'A.tsx', source: '' }, { name: 'B.examples.tsx', source: '' }])).toEqual(['A.tsx']);
  });
  test('relative paths work — sibling in the same directory segment', () => {
    expect(
      filesMissingCoverage([
        { name: 'panels/A.tsx', source: '' },
        { name: 'panels/A.examples.tsx', source: '' },
        { name: 'panels/B.tsx', source: '' },
      ]),
    ).toEqual(['panels/B.tsx']);
  });
});

describe('src/ entry-or-marker ratchet', () => {
  const missing = filesMissingCoverage(srcFiles());
  const baselineSet = new Set(baseline.missing);

  test('no new component file lacks both an entry and a marker', () => {
    expect(missing.filter((f) => !baselineSet.has(f))).toEqual([]);
  });

  // Ratchet: once a file gains an entry or marker, remove it from
  // src/catalogue/missingExamplesBaseline.json to lock the gain in.
  test('the baseline lists only files still missing', () => {
    expect([...baselineSet].filter((f) => !missing.includes(f))).toEqual([]);
  });

  test('the sweep reaches all src/ subdirectories', () => {
    expect(srcFiles().length).toBeGreaterThan(100);
  });
});
