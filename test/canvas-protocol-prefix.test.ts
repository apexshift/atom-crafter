// @vitest-environment node
// Ratchet (#767): eradicate the ambiguous `avb` brand from live code.
//
// Covers the canvas protocol spellings (`avb:`, `data-avb`, `avb-`), the old
// host-bridge type name (`AvbBridge`), and any remaining whole-word `avb` /
// `AVB` token. Historical docs (docs/adr, docs/research, CHANGELOG) keep the
// old words as history and are not scanned. This file and the #726 README
// ratchet may name the retired forms so they can ban them.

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

/** Files allowed to mention the retired prefix (ratchets, census, history). */
const allowFiles = new Set([
  path.join('test', 'canvas-protocol-prefix.test.ts'),
  path.join('test', 'readme-bridge-name.test.ts'),
  path.join('scripts', 'refactor-census.mjs'),
  'CHANGELOG.md',
]);

const banned = [
  /avb:/i,
  /data-avb/i,
  /avb-/i,
  /\bAvbBridge\b/,
  /\bavb\b/i,
  /__AVB__/,
];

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

describe('live code has no avb brand', () => {
  it('scans the live tree', () => {
    expect(files.some((f) => f.endsWith(`${path.sep}shared${path.sep}canvasProtocol.ts`))).toBe(true);
    expect(files.some((f) => f.endsWith(`${path.sep}shared${path.sep}bridgeApi.ts`))).toBe(true);
  });

  it('no live file says avb, AvbBridge, or the retired protocol spellings', () => {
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
