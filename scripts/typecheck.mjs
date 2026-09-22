#!/usr/bin/env node
// The gate for #290 (TS-first conversion of AtomCrafter): today there is one
// root tsconfig.json, so plain `tsc` type-checks it. Once a later ticket
// splits that into the six locked project-reference programs, tsconfig.json
// grows a top-level `references` array — at that point this script switches
// to `tsc -b`, which builds every referenced project, without needing an
// edit here.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const tsconfigPath = fileURLToPath(new URL('../tsconfig.json', import.meta.url));
const tsconfig = JSON.parse(readFileSync(tsconfigPath, 'utf8'));
const hasProjectReferences = Array.isArray(tsconfig.references) && tsconfig.references.length > 0;

const args = hasProjectReferences ? ['tsc', '-b', 'tsconfig.json'] : ['tsc', '-p', 'tsconfig.json'];

const result = spawnSync('pnpm', ['exec', ...args], { stdio: 'inherit' });
process.exit(result.status ?? 1);
