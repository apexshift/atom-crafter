// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findTsNocheckFiles } from '../../scripts/ts-nocheck-ratchet.mjs';
import {
  countTree,
  parseRendererOutput,
  summarizeRuns,
  summarizeShard,
} from '../../scripts/metrics/collect.mjs';

let dir: string;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function makeFile(rel: string, contents: string) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

describe('countTree', () => {
  it('counts a call that follows a template literal', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile('src/after-template.tsx', 'const id = `${name}`;\nuseEffect(() => {}, []);\n');

    expect(countTree(dir).useEffect).toBe(1);
  });

  it('counts calls, not the same names in strings or comments', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile(
      'src/sample.ts',
      [
        'const label = "useEffect(";',
        '// useEffect(',
        '/* setTimeout( */',
        'const hidden = "setTimeout(";',
        'useEffect(() => {}, []);',
        'writeFileSync(path, "setTimeout(");',
        '',
      ].join('\n'),
    );

    const counts = countTree(dir);
    expect(counts.useEffect).toBe(1);
    expect(counts.setTimeout).toBe(0);
    expect(counts.writeFileSync).toBe(1);
    expect(counts.comments).toBe(2);
    expect(counts.roots).toEqual(['src', 'electron', 'shared']);
    expect(counts.extensions).toEqual(['.ts', '.tsx', '.js', '.mjs', '.jsx', '.cjs']);
  });

  it('counts one eslint-disable comment as one exemption', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile(
      'src/lint.ts',
      [
        '// eslint-disable-next-line no-unused-vars',
        'const unused = 1;',
        '// eslint-disable-next-line no-unused-vars, no-console',
        'const also = 2;',
        '// not a disable',
        'const note = "eslint-disable";',
        '',
      ].join('\n'),
    );

    const counts = countTree(dir);
    expect(counts.lintExemptions).toBe(2);
    expect(counts.comments).toBe(3);
  });

  it('counts each line of a block comment and one trailing comment line', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile('src/block.ts', '/*\ntwo\nthree */\n');
    expect(countTree(dir).comments).toBe(3);

    fs.rmSync(dir, { recursive: true, force: true });
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile('src/trail.ts', 'const value = 1; // trailing\n');
    expect(countTree(dir).comments).toBe(1);
  });

  it('sums setTimeout, setInterval, and setImmediate into timers', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile(
      'electron/timers.js',
      ['setTimeout(() => {}, 0);', 'setInterval(() => {}, 0);', 'setImmediate(() => {});', ''].join('\n'),
    );

    const counts = countTree(dir);
    expect(counts.setTimeout).toBe(1);
    expect(counts.setInterval).toBe(1);
    expect(counts.setImmediate).toBe(1);
    expect(counts.timers).toBe(3);
  });

  it('does not count import specifiers or import.meta, and still counts a later call', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile(
      'src/imports.ts',
      [
        'const url = import.meta.url;',
        'import { useEffect } from "react"',
        'useEffect(() => {}, []);',
        'import { setTimeout } from "timers";',
        'import type { setInterval } from "node:timers";',
        '',
      ].join('\n'),
    );

    const counts = countTree(dir);
    expect(counts.useEffect).toBe(1);
    expect(counts.setTimeout).toBe(0);
    expect(counts.setInterval).toBe(0);
  });

  it('skips node_modules, dist, release, and extensions outside the list', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile('src/ok.ts', 'useEffect(() => {}, []);\n');
    makeFile('src/node_modules/pkg/skip.ts', 'useEffect(() => {}, []);\n');
    makeFile('src/dist/skip.ts', 'useEffect(() => {}, []);\n');
    makeFile('src/release/skip.ts', 'useEffect(() => {}, []);\n');
    makeFile('src/note.md', 'useEffect(() => {}, []);\n');

    expect(countTree(dir).useEffect).toBe(1);
  });

  it('counts @ts-nocheck files the same way findTsNocheckFiles does', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile('src/a.ts', '// @ts-nocheck\nexport const x = 1;\n');
    makeFile('src/b.ts', 'export const x = 1;\n');
    makeFile('electron/c.tsx', '/* @ts-nocheck */\nexport const y = 1;\n');
    makeFile('src/d.js', '// @ts-nocheck\n');
    makeFile('other/e.ts', '// @ts-nocheck\n');

    expect(countTree(dir).tsNocheckFiles).toBe(findTsNocheckFiles(dir).length);
    expect(countTree(dir).tsNocheckFiles).toBe(2);
  });
});

describe('summarizeRuns', () => {
  it('returns the hand-computed wall-time sample and the excluded buckets', () => {
    // Sorted sample: 10000, 20000, 40000, 60000. n is even, so the median
    // averages 20000 and 40000. p90 is index ceil(0.9 * 4) - 1 = 3.
    const runs = [
      {
        status: 'completed',
        conclusion: 'success',
        startedAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:10.000Z',
      },
      {
        status: 'completed',
        conclusion: 'failure',
        startedAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:20.000Z',
      },
      {
        status: 'completed',
        conclusion: 'success',
        startedAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:40.000Z',
      },
      {
        status: 'completed',
        conclusion: 'failure',
        startedAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:01:00.000Z',
      },
      {
        status: 'completed',
        conclusion: 'cancelled',
        startedAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:05.000Z',
      },
      { status: 'queued', conclusion: null, startedAt: null, updatedAt: null },
      {
        status: 'completed',
        conclusion: 'success',
        startedAt: null,
        updatedAt: '2024-01-01T00:00:10.000Z',
      },
      {
        status: 'completed',
        conclusion: 'skipped',
        startedAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:01.000Z',
      },
    ];

    expect(summarizeRuns(runs)).toEqual({
      workflow: 'test.yml',
      sampleSize: 4,
      wallTimeMs: { n: 4, median: 30000, p90: 60000, min: 10000, max: 60000 },
      excluded: { incomplete: 2, cancelled: 1, missingTimestamps: 1 },
    });
  });
});

describe('summarizeShard', () => {
  it('treats a node directive in the first 40 lines as node and everything else as jsdom', () => {
    const report = {
      numTotalTests: 3,
      numFailedTests: 1,
      testResults: [
        {
          name: 'node.test.ts',
          startTime: 1000,
          endTime: 1500,
          assertionResults: [{ status: 'passed' }, { status: 'failed' }],
        },
        {
          name: 'dom.test.ts',
          startTime: 1200,
          endTime: 2000,
          assertionResults: [{ status: 'passed' }],
        },
      ],
    };
    const heads: Record<string, string> = {
      'node.test.ts': '// @vitest-environment node\nimport { it } from "vitest";\n',
      'dom.test.ts': 'import { it } from "vitest";\n',
    };

    expect(summarizeShard(report, (file: string) => heads[file] ?? '')).toEqual({
      durationMs: 1000,
      durationSource: 'testResults endTime-startTime',
      files: 2,
      tests: 3,
      jsdomFiles: 1,
      nodeFiles: 1,
      jsdomShare: 0.5,
      failed: 1,
    });

    const late = `${'// pad\n'.repeat(40)}// @vitest-environment node\n`;
    const lateReport = {
      testResults: [{ name: 'late.test.ts', startTime: 0, endTime: 5, assertionResults: [] }],
    };
    expect(summarizeShard(lateReport, () => late).nodeFiles).toBe(0);
    expect(summarizeShard(lateReport, () => late).jsdomFiles).toBe(1);
  });

  it('prefers a top-level duration and falls back to assertion counts', () => {
    const report = {
      duration: 42,
      testResults: [
        {
          name: 'a.test.ts',
          startTime: 0,
          endTime: 9,
          assertionResults: [{ status: 'failed' }, { status: 'passed' }],
        },
      ],
    };

    const summary = summarizeShard(report, () => 'import { it } from "vitest";\n');
    expect(summary.durationMs).toBe(42);
    expect(summary.durationSource).toBe('duration');
    expect(summary.tests).toBe(2);
    expect(summary.failed).toBe(1);
    expect(summarizeShard({ testResults: [] }, () => '').jsdomShare).toBe(0);
  });
});

describe('parseRendererOutput', () => {
  it('counts error TS lines and converts Check time seconds to milliseconds', () => {
    const text = [
      "src/a.ts(1,1): error TS2322: Type 'string' is not assignable to type 'number'.",
      "src/b.ts(2,1): error TS2304: Cannot find name 'x'.",
      'Check time:                    1.25s',
      'Total time:                    2.00s',
    ].join('\n');

    expect(parseRendererOutput(text)).toEqual({ errorCount: 2, checkMs: 1250 });
    expect(parseRendererOutput('error TS1: boom\n')).toEqual({ errorCount: 1, checkMs: null });
  });
});
