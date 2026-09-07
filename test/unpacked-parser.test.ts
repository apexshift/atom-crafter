// @vitest-environment node
// What the dev server loads has to be a real file on disk.
// Ported from test/unpacked-parser.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = path.join('electron', 'astroParser.js');

function closureOf(rel: string, seen = new Set<string>()) {
  if (seen.has(rel)) return seen;
  seen.add(rel);
  const source = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const m of source.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
    let next = path.join(path.dirname(rel), m[1]);
    if (!fs.existsSync(path.join(ROOT, next))) next += '.js';
    if (!fs.existsSync(path.join(ROOT, next))) {
      expect(false, [`the require ${JSON.stringify(m[1])} in ${rel} resolves`, 'nothing on disk answers to it'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      continue;
    }
    closureOf(next, seen);
  }
  return seen;
}

const covers = (pattern: string, rel: string) => {
  if (pattern === rel) return true;
  const re = new RegExp(
    '^' +
      pattern
        .split('**')
        .map((part) => part.split('*').map((p) => p.replace(/[.+^${}()|[\]\\]/g, '\\$&')).join('[^/]*'))
        .join('.*') +
      '$'
  );
  return re.test(rel);
};

describe('unpacked-parser — what the dev server loads is on disk', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const patterns: string[] = pkg.build?.asarUnpack || [];
  const files = [...closureOf(ENTRY)];

  test('the parser and everything it pulls in is unpacked', () => {
    expect(/astroParser\.js/.test(fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8')), 'the parser is what the generated config requires').toBe(true);
    expect(files.length > 1, ['and it pulls in more than itself', files.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    for (const rel of files) {
      expect(patterns.some((p) => covers(p, rel)), [`${rel} is unpacked, so plain Node can read it`, `no asarUnpack pattern covers it — ${patterns.join(' , ')}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('the unpacked copy loads on its own', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-unpacked-'));
    try {
      const unpacked = files.filter((rel) => patterns.some((p) => covers(p, rel)));
      for (const rel of unpacked) {
        const to = path.join(dir, rel);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(path.join(ROOT, rel), to);
      }
      let error = '';
      try {
        execFileSync(process.execPath, ['-e', `require(${JSON.stringify(path.join(dir, ENTRY))})`], {
          stdio: ['ignore', 'ignore', 'pipe'],
          encoding: 'utf8',
        });
      } catch (err: any) {
        error = String(err.stderr || err.message).split('\n').find((l: string) => /Error/.test(l)) || 'it threw';
      }
      expect(!error, ['the unpacked copy loads on its own', error].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
