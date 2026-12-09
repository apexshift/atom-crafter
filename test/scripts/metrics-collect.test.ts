// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import eslintConfig from '../../eslint.config.js';
import { countLintRules, readRatchetBaselines } from '../../scripts/metrics/guardrails.mjs';
import { findTsNocheckFiles } from '../../scripts/ts-nocheck-ratchet.mjs';
import {
  countTree,
  parseRendererOutput,
  summarizeRuns,
  summarizeShard,
  summarizeSlowestShard,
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
    makeFile('electron-renderer/after-template.tsx', 'const id = `${name}`;\nuseEffect(() => {}, []);\n');

    expect(countTree(dir).useEffect).toBe(1);
  });

  it('counts calls, not the same names in strings or comments', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile(
      'electron-renderer/sample.ts',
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
    expect(counts.roots).toEqual(['electron-renderer', 'electron-main', 'shared']);
    expect(counts.extensions).toEqual(['.ts', '.tsx', '.js', '.mjs', '.jsx', '.cjs']);
  });

  it('counts one eslint-disable comment as one exemption', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile(
      'electron-renderer/lint.ts',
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
    makeFile('electron-renderer/block.ts', '/*\ntwo\nthree */\n');
    expect(countTree(dir).comments).toBe(3);

    fs.rmSync(dir, { recursive: true, force: true });
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile('electron-renderer/trail.ts', 'const value = 1; // trailing\n');
    expect(countTree(dir).comments).toBe(1);
  });

  it('sums setTimeout, setInterval, and setImmediate into timers', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile(
      'electron-main/timers.js',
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
      'electron-renderer/imports.ts',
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
    makeFile('electron-renderer/ok.ts', 'useEffect(() => {}, []);\n');
    makeFile('electron-renderer/node_modules/pkg/skip.ts', 'useEffect(() => {}, []);\n');
    makeFile('electron-renderer/dist/skip.ts', 'useEffect(() => {}, []);\n');
    makeFile('electron-renderer/release/skip.ts', 'useEffect(() => {}, []);\n');
    makeFile('electron-renderer/note.md', 'useEffect(() => {}, []);\n');

    expect(countTree(dir).useEffect).toBe(1);
  });

  it('counts @ts-nocheck files the same way findTsNocheckFiles does', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile('electron-renderer/a.ts', '// @ts-nocheck\nexport const x = 1;\n');
    makeFile('electron-renderer/b.ts', 'export const x = 1;\n');
    makeFile('electron-main/c.tsx', '/* @ts-nocheck */\nexport const y = 1;\n');
    makeFile('electron-renderer/d.js', '// @ts-nocheck\n');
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

describe('countLintRules', () => {
  it('counts rules that are on in any block and drops rules that are off', () => {
    expect(
      countLintRules([
        {
          rules: {
            'dropped-off': 'off',
            'dropped-zero': 0,
            'dropped-tuple': ['off', { max: 1 }],
            'tuple-error': ['error', { max: 400 }],
            'numeric-two': 2,
            duplicated: 'error',
            'off-then-error': 'off',
          },
        },
        { rules: { duplicated: 'warn', 'off-then-error': 'error' } },
        { rules: { 'numeric-one': 1 } },
        { plugins: { local: { rules: { 'no-raw-timer': { meta: { type: 'problem' } } } } } },
      ]),
    ).toEqual({
      count: 5,
      rules: ['duplicated', 'numeric-one', 'numeric-two', 'off-then-error', 'tuple-error'],
    });
  });

  it('counts the rules that are on in eslint.config.js', () => {
    expect(countLintRules(eslintConfig)).toEqual({
      count: 8,
      rules: [
        '@typescript-eslint/ban-ts-comment',
        '@typescript-eslint/no-explicit-any',
        'local/no-direct-fs-write',
        'local/no-raw-timer',
        'local/no-unvalidated-assertion',
        'max-lines',
        'no-restricted-imports',
        'no-restricted-syntax',
      ],
    });
  });
});

describe('readRatchetBaselines', () => {
  it('returns maxCount and groups baselines sorted by file and ignores other json', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    const groups = { lint: { 'max-lines': 2 }, typecheck: { TS2322: 0 } };
    makeFile('scripts/alpha.baseline.json', `${JSON.stringify(groups)}\n`);
    makeFile('scripts/beta.baseline.json', `${JSON.stringify({ maxCount: 4 })}\n`);
    makeFile('scripts/notes.json', `${JSON.stringify({ maxCount: 9 })}\n`);

    expect(readRatchetBaselines(dir)).toEqual([
      { file: 'scripts/alpha.baseline.json', kind: 'groups', groups },
      { file: 'scripts/beta.baseline.json', kind: 'maxCount', maxCount: 4 },
    ]);
  });

  it('returns a counts baseline', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    const counts = { 'electron-renderer/panels': 2 };
    makeFile('scripts/paths.baseline.json', `${JSON.stringify({ counts })}\n`);

    expect(readRatchetBaselines(dir)).toEqual([{ file: 'scripts/paths.baseline.json', kind: 'counts', counts }]);
  });

  it('throws when maxCount is a string', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-collect-'));
    makeFile('scripts/bad.baseline.json', `${JSON.stringify({ maxCount: '3' })}\n`);

    expect(() => readRatchetBaselines(dir)).toThrow();
  });

  it('classifies every baseline file in this repo', () => {
    const root = fileURLToPath(new URL('../..', import.meta.url));
    const entries = readRatchetBaselines(root);
    const files = fs
      .readdirSync(path.join(root, 'scripts'))
      .filter((name) => name.endsWith('.baseline.json'))
      .map((name) => `scripts/${name}`)
      .sort();

    expect(entries.map((entry) => entry.file)).toEqual(files);
    expect(entries.map((entry) => entry.kind)).toEqual(
      files.map((file) => {
        if (file === 'scripts/check-ratchet.baseline.json') return 'groups';
        if (file === 'scripts/legal-path.baseline.json') return 'counts';
        return 'maxCount';
      }),
    );
  });
});

describe('summarizeSlowestShard', () => {
  it('returns the hand-computed shard sample, runner buckets, and excluded runs', () => {
    const start = '2024-01-01T00:00:00.000Z';
    const ended = (seconds: number) => `2024-01-01T00:00:${String(seconds).padStart(2, '0')}.000Z`;
    const job = (name: string, conclusion: string, seconds: number | null) => ({
      name,
      conclusion,
      startedAt: seconds === null ? null : start,
      completedAt: seconds === null ? null : ended(seconds),
    });

    expect(
      summarizeSlowestShard([
        {
          databaseId: 11,
          url: 'https://example.test/runs/11',
          jobs: [
            job('lint', 'success', 5),
            job('test (windows-latest, 1)', 'success', 10),
            job('test (windows-latest, 2)', 'success', 50),
            job('test (macos-latest, 1)', 'success', 50),
            job('test (1)', 'failure', 20),
            job('test (ubuntu-latest, 1)', 'skipped', 99),
          ],
        },
        {
          databaseId: 10,
          url: 'https://example.test/runs/10',
          jobs: [job('test (ubuntu-latest, 2)', 'success', 10), job('test (ubuntu-latest, 1)', 'failure', 30)],
        },
        {
          databaseId: 9,
          url: 'https://example.test/runs/9',
          jobs: [job('test (ubuntu-latest, 1)', 'success', 10)],
        },
        {
          databaseId: 8,
          url: 'https://example.test/runs/8',
          jobs: [job('test (1)', 'success', 40)],
        },
        {
          databaseId: 7,
          url: 'https://example.test/runs/7',
          jobs: [job('test (ubuntu-latest, 1)', 'skipped', 15)],
        },
        {
          databaseId: 6,
          url: 'https://example.test/runs/6',
          jobs: [job('test (ubuntu-latest, 1)', 'success', null)],
        },
      ]),
    ).toEqual({
      meaning:
        "longest job on a completed run whose name starts with 'test ('. Duration is completedAt minus startedAt. The sample is the same runs as wallTimeMs.",
      jobNamePrefix: 'test (',
      sampleSize: 4,
      durationMs: { n: 4, median: 35000, p90: 50000, min: 10000, max: 50000 },
      byRunner: {
        'ubuntu-latest': { n: 2, median: 20000, min: 10000, max: 30000 },
        unspecified: { n: 1, median: 40000, min: 40000, max: 40000 },
        'windows-latest': { n: 1, median: 50000, min: 50000, max: 50000 },
      },
      latest: {
        databaseId: 11,
        jobName: 'test (windows-latest, 2)',
        durationMs: 50000,
        url: 'https://example.test/runs/11',
      },
      excluded: { noTestShard: 1, missingTimestamps: 1 },
    });

    expect(
      summarizeSlowestShard([
        {
          databaseId: 1,
          url: 'https://example.test/runs/1',
          jobs: [job('test (1)', 'skipped', 1)],
        },
      ]).latest,
    ).toBeNull();
  });
});
