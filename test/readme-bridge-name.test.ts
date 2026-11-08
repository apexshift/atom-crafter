// @vitest-environment node
// Ratchet (#726): READMEs that describe the live code must name the live bridge.
// The preload exposes `window.bridge`, typed by shared/bridgeApi.ts. Agents copy
// whatever the READMEs say, so the retired `window.avb` name and the deleted
// `avbBridge.ts` file must not creep back in. Historical docs (docs/adr,
// docs/research, docs/wayfinder, CHANGELOG) keep the old words as history and
// are not scanned.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const liveDirs = ['src', 'electron', 'shared', 'test', 'scripts', 'eslint-rules'];

const readmes = (dir: string, out: string[] = []): string[] => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) readmes(full, out);
    else if (entry.name === 'README.md') out.push(full);
  }
  return out;
};

const files = [
  path.join(root, 'README.md'),
  ...liveDirs.flatMap((d) => readmes(path.join(root, d))),
];

const retired = [/\bwindow\.avb\b/, /\bavbBridge(\.ts)?\b/];

describe('live READMEs name the live bridge', () => {
  it('finds the READMEs it guards', () => {
    expect(files.map((f) => path.relative(root, f))).toEqual(
      expect.arrayContaining(['electron/README.md', 'shared/README.md', 'src/README.md', 'src/panels/README.md']),
    );
  });

  it('no live README says window.avb or avbBridge', () => {
    const hits: string[] = [];
    for (const file of files) {
      fs.readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (retired.some((re) => re.test(line))) hits.push(`${path.relative(root, file)}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
