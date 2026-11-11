// @vitest-environment node
// Ratchet (#767): the canvas↔app protocol prefix is `atom`, owned by
// shared/canvasProtocol.ts. The retired `avb:` / `data-avb` / `avb-` spellings
// must not creep back into live code — a partial rename desyncs the iframe
// with no failing behaviour test. Historical docs (docs/adr, docs/research,
// CHANGELOG) keep the old words as history and are not scanned.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Directories whose contents are history, build output, or package noise. */
const skipDirs = new Set([
  'node_modules',
  'docs',
  'dist',
  'resources',
  '.tmp',
  '.git',
  'coverage',
]);

/** Files allowed to mention the retired prefix (this ratchet, the #726 bridge ratchet). */
const allowFiles = new Set([
  path.join('test', 'canvas-protocol-prefix.test.ts'),
  path.join('test', 'readme-bridge-name.test.ts'),
]);

const banned = [/avb:/, /data-avb/, /avb-/];

const scanExt = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.md']);

function collect(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.github') {
      if (skipDirs.has(entry.name)) continue;
    }
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(full, out);
    else if (scanExt.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

const files = collect(root);

describe('canvas protocol uses atom, not avb', () => {
  it('scans the live tree', () => {
    expect(files.some((f) => f.endsWith(`${path.sep}shared${path.sep}canvasProtocol.ts`))).toBe(true);
    expect(files.some((f) => f.endsWith(`${path.sep}electron${path.sep}morphClient.ts`))).toBe(true);
  });

  it('no live file says avb:, data-avb, or avb-', () => {
    const hits: string[] = [];
    for (const file of files) {
      const rel = path.relative(root, file);
      if (allowFiles.has(rel)) continue;
      fs.readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (banned.some((re) => re.test(line))) {
            hits.push(`${rel}:${i + 1}: ${line.trim()}`);
          }
        });
    }
    expect(hits).toEqual([]);
  });
});
