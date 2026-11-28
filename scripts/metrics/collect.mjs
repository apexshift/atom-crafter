#!/usr/bin/env node
// Baseline snapshot for later refactor claims. Prints one JSON object on stdout.
// Call and comment numbers come from the TypeScript parser. The scanner alone
// stops at the first template literal, so later calls in the same file vanish.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { findTsNocheckFiles } from '../ts-nocheck-ratchet.mjs';

const ROOTS = ['src', 'electron', 'shared'];
const EXTENSIONS = ['.ts', '.tsx', '.js', '.mjs', '.jsx', '.cjs'];
const EXTENSION_SET = new Set(EXTENSIONS);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'release']);
const CALL_NAMES = new Set(['useEffect', 'setTimeout', 'setInterval', 'setImmediate', 'writeFileSync']);
const CI_REPO = 'apexshift/atom-crafter';
const CI_WORKFLOW = 'test.yml';
const TIMING_PROTOCOL =
  'three cold runs then three warm runs; cold deletes node_modules/.vite/vitest before each run and leaves the rest of node_modules/.vite; warm leaves caches; median of the three runs in milliseconds';
const DURATION_MEANING = 'sum of per-shard durations, not one wall clock';
const CHILD_MAX_BUFFER = 64 * 1024 * 1024;

function fail(message) {
  console.error(message);
  const err = new Error(message);
  err.code = 'METRICS_FAIL';
  throw err;
}

function lineStartsOf(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function lineAt(starts, pos) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (starts[mid] > pos) hi = mid - 1;
    else lo = mid;
  }
  return lo;
}

function scriptKind(ext) {
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function calleeName(expression) {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.name)) return expression.name.text;
  return null;
}

// Calls are real call expressions, so a template literal earlier in the file
// cannot hide them. Import specifiers are not calls. Comment lines are source
// lines that contain a comment, counted once per line. One eslint-disable
// comment is one exemption, however many rules it names.
function accumulate(fileName, text, ext, counts) {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, scriptKind(ext));
  const lineStarts = lineStartsOf(text);
  const commentLines = new Set();
  const seenRanges = new Set();

  function takeRanges(ranges) {
    if (!ranges) return;
    for (const range of ranges) {
      const key = `${range.pos}:${range.end}`;
      if (seenRanges.has(key)) continue;
      seenRanges.add(key);
      const startLine = lineAt(lineStarts, range.pos);
      const endLine = lineAt(lineStarts, Math.max(range.pos, range.end - 1));
      for (let line = startLine; line <= endLine; line++) commentLines.add(line);
      if (text.slice(range.pos, range.end).includes('eslint-disable')) counts.lintExemptions += 1;
    }
  }

  function visit(node) {
    takeRanges(ts.getLeadingCommentRanges(text, node.pos));
    takeRanges(ts.getTrailingCommentRanges(text, node.end));
    if (ts.isCallExpression(node)) {
      const name = calleeName(node.expression);
      if (name && CALL_NAMES.has(name)) counts[name] += 1;
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  takeRanges(ts.getTrailingCommentRanges(text, source.end));
  counts.comments += commentLines.size;
}

function walk(dir, visit) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(fullPath, visit);
    } else if (entry.isFile()) {
      visit(fullPath);
    }
  }
}

export function countTree(rootDir) {
  const counts = {
    roots: [...ROOTS],
    extensions: [...EXTENSIONS],
    useEffect: 0,
    setTimeout: 0,
    setInterval: 0,
    setImmediate: 0,
    timers: 0,
    writeFileSync: 0,
    lintExemptions: 0,
    tsNocheckFiles: findTsNocheckFiles(rootDir).length,
    comments: 0,
  };

  for (const dir of ROOTS) {
    walk(path.join(rootDir, dir), (file) => {
      const ext = path.extname(file);
      if (!EXTENSION_SET.has(ext)) return;
      accumulate(file, readFileSync(file, 'utf8'), ext, counts);
    });
  }

  counts.timers = counts.setTimeout + counts.setInterval + counts.setImmediate;
  return counts;
}

function median(sorted) {
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

// Nearest rank. Index is ceil(p * n) - 1 on the sorted values.
function nearestRank(sorted, p) {
  const n = sorted.length;
  if (n === 0) return 0;
  return sorted[Math.ceil(p * n) - 1];
}

function wallTimeMs(run) {
  if (!run.startedAt || !run.updatedAt) return null;
  const start = Date.parse(run.startedAt);
  const end = Date.parse(run.updatedAt);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return end - start;
}

// Cancelled is its own bucket. Skipped and other finished non-results share
// `incomplete` with runs that never finished. The schema has no other bucket.
export function summarizeRuns(runs) {
  const excluded = { incomplete: 0, cancelled: 0, missingTimestamps: 0 };
  const durations = [];
  for (const run of runs) {
    if (run.conclusion === 'cancelled' || run.status === 'cancelled') {
      excluded.cancelled += 1;
      continue;
    }
    if (run.status !== 'completed' || (run.conclusion !== 'success' && run.conclusion !== 'failure')) {
      excluded.incomplete += 1;
      continue;
    }
    const ms = wallTimeMs(run);
    if (ms === null) {
      excluded.missingTimestamps += 1;
      continue;
    }
    durations.push(ms);
  }
  durations.sort((a, b) => a - b);
  const n = durations.length;
  return {
    workflow: CI_WORKFLOW,
    sampleSize: n,
    wallTimeMs: {
      n,
      median: median(durations),
      p90: nearestRank(durations, 0.9),
      min: n === 0 ? 0 : durations[0],
      max: n === 0 ? 0 : durations[n - 1],
    },
    excluded,
  };
}

function firstLines(text, limit) {
  let lines = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      lines += 1;
      if (lines === limit) return text.slice(0, i);
    }
  }
  return text;
}

function hasNodeEnvironment(head) {
  return firstLines(String(head ?? ''), 40).includes('@vitest-environment node');
}

function assertionsOf(report) {
  const results = Array.isArray(report.testResults) ? report.testResults : [];
  const all = [];
  for (const result of results) {
    if (Array.isArray(result.assertionResults)) all.push(...result.assertionResults);
  }
  return all;
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

// Prefer a numeric top-level `duration` when the report has one. Otherwise the
// shard duration is max endTime minus min startTime across testResults.
function shardDuration(report) {
  if (finiteNumber(report.duration)) return { durationMs: report.duration, durationSource: 'duration' };
  const results = Array.isArray(report.testResults) ? report.testResults : [];
  let minStart = Infinity;
  let maxEnd = -Infinity;
  for (const result of results) {
    if (finiteNumber(result.startTime)) minStart = Math.min(minStart, result.startTime);
    if (finiteNumber(result.endTime)) maxEnd = Math.max(maxEnd, result.endTime);
  }
  const durationMs = Number.isFinite(minStart) && Number.isFinite(maxEnd) ? maxEnd - minStart : 0;
  return { durationMs, durationSource: 'testResults endTime-startTime' };
}

export function summarizeShard(report, readFileHead) {
  const { durationMs, durationSource } = shardDuration(report);
  const results = Array.isArray(report.testResults) ? report.testResults : [];
  const files = results.length;
  let nodeFiles = 0;
  for (const result of results) {
    const head = typeof result.name === 'string' ? readFileHead(result.name) : '';
    if (hasNodeEnvironment(head)) nodeFiles += 1;
  }
  const jsdomFiles = files - nodeFiles;
  const tests = finiteNumber(report.numTotalTests) ? report.numTotalTests : assertionsOf(report).length;
  const failed = finiteNumber(report.numFailedTests)
    ? report.numFailedTests
    : assertionsOf(report).filter((assertion) => assertion.status === 'failed').length;
  return {
    durationMs,
    durationSource,
    files,
    tests,
    jsdomFiles,
    nodeFiles,
    jsdomShare: files === 0 ? 0 : jsdomFiles / files,
    failed,
  };
}

export function parseRendererOutput(text) {
  let errorCount = 0;
  let checkMs = null;
  for (const line of String(text).split(/\r?\n/)) {
    if (line.includes('error TS')) errorCount += 1;
    const match = line.match(/Check time:\s*([0-9]+(?:\.[0-9]+)?)s/);
    if (match) checkMs = Math.round(Number(match[1]) * 1000);
  }
  return { errorCount, checkMs };
}

function repoRoot() {
  return path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
}

function readGit(root) {
  const sha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
  if (sha.error || sha.status !== 0) console.error('git rev-parse HEAD failed');
  if (status.error || status.status !== 0) console.error('git status --porcelain failed');
  return {
    sha: (sha.stdout ?? '').trim(),
    dirty: Boolean(status.error) || status.status !== 0 || (status.stdout ?? '').trim().length > 0,
  };
}

function readHost() {
  return {
    cores: os.cpus().length,
    loadavg1: os.loadavg()[0],
    platform: os.platform(),
    node: process.version,
  };
}

function spawnCommand(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: CHILD_MAX_BUFFER,
  });
  if (result.error && result.error.code === 'ENOENT') fail(`required command missing: ${command}`);
  if (result.error) fail(result.error.message);
  return result;
}

function collectCi() {
  console.error(`ci ${CI_WORKFLOW}`);
  const result = spawnCommand('gh', [
    'run', 'list',
    '--repo', CI_REPO,
    '--workflow', CI_WORKFLOW,
    '--limit', '100',
    '--json', 'databaseId,status,conclusion,createdAt,startedAt,updatedAt,url',
  ]);
  if (result.status !== 0) fail(result.stderr || `gh run list failed (exit ${result.status})`);
  let runs;
  try {
    runs = JSON.parse(result.stdout);
  } catch {
    fail('gh run list JSON could not be parsed');
  }
  if (!Array.isArray(runs)) fail('gh run list JSON was not an array');
  return summarizeRuns(runs);
}

function collectVitest(root) {
  const shards = [];
  for (let n = 1; n <= 4; n++) {
    const outputFile = path.join(os.tmpdir(), `atom-crafter-metrics-${process.pid}-shard${n}.json`);
    console.error(`vitest shard ${n}/4`);
    try {
      // Ignore the child's stdio. A full-suite log can exceed the pipe buffer and
      // kill the process before Vitest writes the report file.
      const result = spawnSync('pnpm', [
        'test',
        '--reporter=json',
        `--outputFile=${outputFile}`,
        `--shard=${n}/4`,
      ], {
        cwd: root,
        stdio: 'ignore',
      });
      if (result.error && result.error.code === 'ENOENT') fail('required command missing: pnpm');
      if (result.error) fail(result.error.message);
      let text;
      try {
        text = readFileSync(outputFile, 'utf8');
      } catch {
        fail(`shard ${n}/4 did not write a JSON report (exit ${result.status})`);
      }
      let report;
      try {
        report = JSON.parse(text);
      } catch {
        fail(`shard ${n}/4 JSON could not be parsed`);
      }
      shards.push({ shard: `${n}/4`, ...summarizeShard(report, readFileSyncUtf8) });
    } finally {
      rmSync(outputFile, { force: true });
    }
  }
  return { shards, totals: shardTotals(shards) };
}

function readFileSyncUtf8(filePath) {
  try {
    return readFileSync(filePath, 'utf8');
  } catch (err) {
    fail(`could not read ${filePath}: ${err.message}`);
  }
}

function shardTotals(shards) {
  let durationMs = 0;
  let files = 0;
  let tests = 0;
  let jsdomFiles = 0;
  let failed = 0;
  for (const shard of shards) {
    durationMs += shard.durationMs;
    files += shard.files;
    tests += shard.tests;
    jsdomFiles += shard.jsdomFiles;
    failed += shard.failed;
  }
  return {
    durationMs,
    files,
    tests,
    jsdomFiles,
    jsdomShare: files === 0 ? 0 : jsdomFiles / files,
    failed,
    durationMeaning: DURATION_MEANING,
  };
}

function collectRenderer(root) {
  console.error('renderer tsc');
  const result = spawnCommand('pnpm', [
    'exec', 'tsc',
    '-p', 'tsconfig.renderer.json',
    '--noEmit',
    '--extendedDiagnostics',
  ], root);
  const parsed = parseRendererOutput(`${result.stdout ?? ''}\n${result.stderr ?? ''}`);
  return {
    command: 'tsc -p tsconfig.renderer.json --noEmit --extendedDiagnostics',
    errorCount: parsed.errorCount,
    checkMs: parsed.checkMs,
    exitCode: result.status === null ? 1 : result.status,
  };
}

function clearToolCaches(root) {
  // Vitest keeps its cache at node_modules/.vite/vitest. The rest of node_modules/.vite
  // belongs to `pnpm dev`. Cold means that Vitest cache is gone, not a reboot.
  rmSync(path.join(root, 'node_modules', '.vite', 'vitest'), { recursive: true, force: true });
}

function timeOne(root, args) {
  const start = performance.now();
  const result = spawnSync('pnpm', args, { cwd: root, stdio: 'ignore' });
  if (result.error && result.error.code === 'ENOENT') fail('required command missing: pnpm');
  if (result.error) fail(result.error.message);
  return {
    ms: Math.round(performance.now() - start),
    exitCode: result.status === null ? 1 : result.status,
  };
}

function summarizeTimingRuns(samples) {
  const runsMs = samples.map((sample) => sample.ms);
  const sorted = [...runsMs].sort((a, b) => a - b);
  return {
    runsMs,
    medianMs: median(sorted),
    minMs: sorted[0] ?? 0,
    maxMs: sorted[sorted.length - 1] ?? 0,
    exitCodes: samples.map((sample) => sample.exitCode),
  };
}

function collectTimings(root) {
  const commands = {};
  for (const name of ['test', 'lint', 'typecheck']) {
    const cold = [];
    const warm = [];
    for (let i = 0; i < 3; i++) {
      console.error(`timing ${name} cold ${i + 1}/3`);
      clearToolCaches(root);
      const sample = timeOne(root, [name]);
      console.error(`timing ${name} cold ${i + 1}/3 exit ${sample.exitCode} ${sample.ms}ms`);
      cold.push(sample);
    }
    for (let i = 0; i < 3; i++) {
      console.error(`timing ${name} warm ${i + 1}/3`);
      const sample = timeOne(root, [name]);
      console.error(`timing ${name} warm ${i + 1}/3 exit ${sample.exitCode} ${sample.ms}ms`);
      warm.push(sample);
    }
    commands[name] = { cold: summarizeTimingRuns(cold), warm: summarizeTimingRuns(warm) };
  }
  return { protocol: TIMING_PROTOCOL, commands };
}

function run() {
  const args = process.argv.slice(2);
  let countsOnly = false;
  let timings = false;
  for (const arg of args) {
    if (arg === '--counts-only') countsOnly = true;
    else if (arg === '--timings') timings = true;
    else fail(`unknown argument: ${arg}`);
  }

  const root = repoRoot();
  const snapshot = {
    schemaVersion: 1,
    collectedAt: new Date().toISOString(),
    git: readGit(root),
    host: readHost(),
    ci: null,
    vitest: null,
    renderer: null,
    timings: null,
    counts: countTree(root),
  };
  if (!countsOnly) {
    snapshot.ci = collectCi();
    snapshot.vitest = collectVitest(root);
    snapshot.renderer = collectRenderer(root);
  }
  if (timings) snapshot.timings = collectTimings(root);
  console.log(JSON.stringify(snapshot, null, 2));
}

function isCli() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (isCli()) {
  try {
    run();
  } catch (err) {
    if (err && err.code === 'METRICS_FAIL') process.exit(1);
    throw err;
  }
}
