#!/usr/bin/env node
// Count ESLint errors by rule against scripts/check-ratchet.baseline.json.
//
// Rules stay at error severity in eslint.config.js. This wrapper is what
// lets `pnpm lint` pass while those existing errors are still there: a
// count may fall, and a count that rises fails. #972's CI job runs
// `pnpm lint` and inherits this gate. It does not add the job.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  countEslintResults,
  readBaseline,
  report,
  totalCount,
  unexpectedFailure,
} from './count-ratchet.mjs';

export function runEslint(rootDir) {
  // Checkout stamps every mtime, so a metadata cache misses. Content hashing
  // is what `.eslintcache` in CI actually reuses. The JSON formatter still
  // prints every file, cached or not, and that is what the counts read.
  return spawnSync(
    'pnpm',
    ['exec', 'eslint', '.', '-f', 'json', '--cache', '--cache-strategy', 'content'],
    {
      cwd: rootDir,
      encoding: 'utf8',
      // The JSON formatter includes source for files with errors. The default
      // 1 MiB buffer is already close on this tree.
      maxBuffer: 32 * 1024 * 1024,
    },
  );
}

function main() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const result = runEslint(rootDir);
  if (result.error) {
    console.error(`lint ratchet: eslint failed to start (${result.error.message}).`);
    process.exit(1);
  }
  const status = result.status ?? 1;
  // ESLint uses exit 2 for a config or crash. Those are not baseline debt.
  if (status >= 2) {
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.stdout) process.stdout.write(result.stdout);
    console.error(`lint ratchet: eslint exited ${status} before the baseline could be applied.`);
    process.exit(status);
  }

  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch (err) {
    if (result.stderr) process.stderr.write(result.stderr);
    console.error(`lint ratchet: eslint did not return JSON (${err.message}).`);
    process.exit(1);
  }

  let counted;
  try {
    counted = countEslintResults(parsed);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  if (unexpectedFailure(status, totalCount(counted.counts))) {
    if (result.stderr) process.stderr.write(result.stderr);
    console.error(`lint ratchet: eslint exited ${status} but reported no errors.`);
    process.exit(status || 1);
  }
  if (result.stderr) process.stderr.write(result.stderr);

  let verdict;
  try {
    verdict = report('lint', counted.counts, readBaseline().lint);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  if (!verdict.ok) {
    for (const detail of counted.details) {
      const rel = path.relative(rootDir, detail.filePath);
      console.error(`${rel}:${detail.line}:${detail.column}  ${detail.ruleId}  ${detail.message}`);
    }
    console.error(verdict.lines.join('\n'));
    process.exit(1);
  }
  console.log(verdict.lines.join('\n'));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
