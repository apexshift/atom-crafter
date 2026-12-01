#!/usr/bin/env node
// Gate for the programs whose strict flags already pass, plus a ratchet
// for the test program.
//
// tsconfig.base.json holds the shared strict flags. shared, main, preload,
// and morph extend it. `tsc -b` on those four is a hard gate.
//
// tsconfig.tests.json extends the base, so test/ and the app sources it
// includes use the same strict flags as the other programs. Its diagnostics
// are counted by TS code against scripts/check-ratchet.baseline.json. A
// count may fall. A count that rises fails this command.
import { spawnSync } from 'node:child_process';
import {
  countTsDiagnostics,
  readBaseline,
  report,
  totalCount,
  unexpectedFailure,
} from './count-ratchet.mjs';
import { runRendererRatchet } from './renderer-tsc-ratchet.mjs';

const strict = [
  'tsconfig.shared.json',
  'tsconfig.main.json',
  'tsconfig.preload.json',
  'tsconfig.morphClient.json',
];

function run(args) {
  const result = spawnSync('pnpm', ['exec', 'tsc', ...args], { stdio: 'inherit' });
  return result.status ?? 1;
}

const built = run(['-b', ...strict]);
if (built !== 0) process.exit(built);

const tests = spawnSync('pnpm', ['exec', 'tsc', '-p', 'tsconfig.tests.json', '--pretty', 'false'], {
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
});
if (tests.error) {
  console.error(`typecheck ratchet: tsc failed to start (${tests.error.message}).`);
  process.exit(1);
}
const status = tests.status ?? 1;
const output = `${tests.stdout ?? ''}${tests.stderr ?? ''}`;
const counts = countTsDiagnostics(output);
if (unexpectedFailure(status, totalCount(counts))) {
  process.stderr.write(output);
  console.error(`typecheck ratchet: tsc exited ${status} but reported no diagnostics.`);
  process.exit(status || 1);
}

let verdict;
try {
  verdict = report('typecheck', counts, readBaseline().typecheck);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
if (!verdict.ok) {
  process.stderr.write(output);
  console.error(verdict.lines.join('\n'));
} else {
  console.log(verdict.lines.join('\n'));
}

const renderer = runRendererRatchet();
const write = renderer.exitCode === 0 ? console.log : console.error;
if (renderer.lines.length > 0) write(renderer.lines.join('\n'));
if (renderer.showOutput && renderer.output) {
  process.stderr.write(renderer.output.endsWith('\n') ? renderer.output : `${renderer.output}\n`);
}
process.exit(!verdict.ok || renderer.exitCode !== 0 ? 1 : 0);
