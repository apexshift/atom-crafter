#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
  'tsconfig.engine.json',
  'tsconfig.main.json',
  'tsconfig.preload.json',
  'tsconfig.morphClient.json',
];

export function acceptFrameTypecheck({ status, output, sourceCount }) {
  if (status === 0) return true;
  if (sourceCount !== 0) return false;
  const errors = output.split(/\r?\n/).filter((line) => /error TS\d+/.test(line));
  return errors.length > 0 && errors.every((line) => /error TS18003\b/.test(line));
}

export function countFrameSources(dir) {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) count += countFrameSources(full);
    else if (/\.tsx?$/.test(entry.name)) count += 1;
  }
  return count;
}

export function runFrameTypecheck(cwd = fileURLToPath(new URL('..', import.meta.url))) {
  const tscJs = path.join(cwd, 'node_modules', 'typescript', 'lib', 'tsc.js');
  const result = spawnSync(process.execPath, [tscJs, '-p', 'tsconfig.frame.json', '--pretty', 'false'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  const output = result.error
    ? `typecheck: tsc failed to start (${result.error.message}).`
    : `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const status = result.error ? 1 : (result.status ?? 1);
  const sourceCount = countFrameSources(path.join(cwd, 'frame'));
  return { ok: acceptFrameTypecheck({ status, output, sourceCount }), status, output, sourceCount };
}

function run(args) {
  const result = spawnSync('pnpm', ['exec', 'tsc', ...args], { stdio: 'inherit' });
  return result.status ?? 1;
}

function main() {
  const built = run(['-b', ...strict]);
  if (built !== 0) process.exit(built);

  const frame = runFrameTypecheck();
  if (!frame.ok) {
    process.stderr.write(frame.output.endsWith('\n') ? frame.output : `${frame.output}\n`);
    console.error(`typecheck: tsconfig.frame.json failed with ${frame.sourceCount} frame source file(s).`);
    process.exit(frame.status || 1);
  }
  if (frame.status !== 0) {
    console.log('typecheck: frame/ has no TypeScript files.');
  }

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
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
