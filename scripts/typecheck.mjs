#!/usr/bin/env node
// Gate for the programs whose strict flags already pass.
//
// tsconfig.base.json holds the shared strict flags. shared, main, preload,
// and morph extend it and are included below. `tsc -b` on those four is the
// strict gate.
//
// tsconfig.renderer.json extends the same base and still typechecks src, but
// `tsc -p tsconfig.renderer.json` reports 1050 `error TS` diagnostics
// (measured 18 Nov 2026, before the extends split). It stays out of this
// command until that count is 0. Adding it here would turn `pnpm typecheck` red.
//
// tsconfig.tests.json does not extend the base. It stays the wider, looser
// program that still checks test/. Run it after the strict build so a test-only
// type error still fails this command.
import { spawnSync } from 'node:child_process';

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

process.exit(run(['-p', 'tsconfig.tests.json']));
