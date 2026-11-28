#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const reporter = join(root, 'scripts/vitest-file-cost.mjs');
const vitest = join(root, 'node_modules/vitest/vitest.mjs');
const result = spawnSync(process.execPath, [vitest, 'run', '--reporter', reporter], {
  cwd: root,
  encoding: 'utf8',
});
if (result.status !== 0) {
  process.stderr.write(result.stderr ?? '');
  process.stderr.write(result.stdout ?? '');
  process.exit(result.status ?? 1);
}
const line = (result.stdout ?? '').split('\n').find((entry) => entry.startsWith('{"files"'));
if (!line) {
  process.stderr.write('shard weight reporter printed no file costs\n');
  process.exit(1);
}
const { files } = JSON.parse(line);
const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
writeFileSync(join(root, 'scripts/shard-weights.json'), `${JSON.stringify(sorted, null, 2)}\n`);
