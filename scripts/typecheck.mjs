#!/usr/bin/env node
// The gate for #290 (TS-first conversion of AtomCrafter): runs tsc against
// tsconfig.tests.json, which is the tests program of the six-program split
// and covers shared, src, electron, and test. The per-program configs
// (tsconfig.shared.json, tsconfig.renderer.json, tsconfig.main.json, etc.)
// gate their own programs at build time; this script covers the type-check
// gate for the full source tree using the tests program as the umbrella.
import { spawnSync } from 'node:child_process';

const result = spawnSync('pnpm', ['exec', 'tsc', '-p', 'tsconfig.tests.json'], {
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
