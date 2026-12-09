#!/usr/bin/env node
// The `@ts-nocheck` ratchet (#291): `eslint.config.js` deliberately leaves
// `@ts-nocheck` out of `ban-ts-comment` because every one of the five
// pre-existing suppressions (the prop panels, extracted from PropsPanel.jsx)
// would otherwise fail `pnpm lint` today. This script is the actual gate —
// it counts current suppressions against the locked baseline in
// ts-nocheck-ratchet.baseline.json and only fails on a regression. As later
// tickets clear a suppression, lower `maxCount` in that file to match.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const TS_NOCHECK = /^\s*(\/\/|\/\*)\s*@ts-nocheck\b/;
export const DEFAULT_SCAN_DIRS = ['electron-renderer', 'shared', 'electron-main'];
const EXTENSIONS = new Set(['.ts', '.tsx']);

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      walk(fullPath, files);
    } else if (EXTENSIONS.has(path.extname(entry))) {
      files.push(fullPath);
    }
  }
  return files;
}

// Returns paths (relative to rootDir) of files containing a `@ts-nocheck`
// directive, searched under `scanDirs`.
export function findTsNocheckFiles(rootDir, scanDirs = DEFAULT_SCAN_DIRS) {
  const offenders = [];
  for (const dir of scanDirs) {
    const absoluteDir = path.join(rootDir, dir);
    let files;
    try {
      files = walk(absoluteDir);
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    for (const file of files) {
      const contents = readFileSync(file, 'utf8');
      if (contents.split('\n').some((line) => TS_NOCHECK.test(line))) {
        offenders.push(path.relative(rootDir, file).split(path.sep).join('/'));
      }
    }
  }
  return offenders;
}

function main() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const baselinePath = fileURLToPath(new URL('./ts-nocheck-ratchet.baseline.json', import.meta.url));
  const { maxCount } = JSON.parse(readFileSync(baselinePath, 'utf8'));

  const offenders = findTsNocheckFiles(rootDir);
  const count = offenders.length;

  if (count > maxCount) {
    console.error(
      `@ts-nocheck ratchet: found ${count} suppressions, baseline is ${maxCount}.\n` +
        `New @ts-nocheck comments are not allowed — use a real type or fix the flagged file instead.\n` +
        `Files:\n${offenders.map((f) => `  - ${f}`).join('\n')}`,
    );
    process.exit(1);
  }

  if (count < maxCount) {
    console.log(
      `@ts-nocheck ratchet: ${count} suppressions found, baseline is ${maxCount}. ` +
        `Lower "maxCount" in scripts/ts-nocheck-ratchet.baseline.json to ${count} to lock in the improvement.`,
    );
  } else {
    console.log(`@ts-nocheck ratchet: ${count} suppressions found, matching baseline.`);
  }
}

// Only run as a CLI, not when imported by tests.
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
