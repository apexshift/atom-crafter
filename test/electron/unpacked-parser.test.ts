// @vitest-environment node
// What the dev server loads has to be a real file on disk.
// Ported from test/unpacked-parser.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import ts from 'typescript';
import { covers } from '../buildPatterns';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENTRY = path.join('electron-main', 'parse', 'astroParser.ts');

// Where tsc emits a main-process source file: tsconfig.main.json compiles
// electron/**/*.ts into dist/ with rootDir `.`, so electron/x.ts → dist/electron/x.js.
const emitted = (rel: string) => path.join('dist', rel.replace(/\.ts$/, '.js'));

function resolveLocal(fromRel: string, spec: string): string | null {
  let next = path.join(path.dirname(fromRel), spec);
  if (fs.existsSync(path.join(ROOT, next))) return next;
  for (const ext of ['.ts', '.js', '.mjs', '.cjs']) {
    if (fs.existsSync(path.join(ROOT, next + ext))) return next + ext;
  }
  return null;
}

function closureOf(rel: string, seen = new Set<string>()) {
  if (seen.has(rel)) return seen;
  seen.add(rel);
  // Type-only imports/exports are erased at emit, so plain Node never loads
  // them — drop them before following specifiers (#732: shared/nodeKinds.ts).
  const source = fs
    .readFileSync(path.join(ROOT, rel), 'utf8')
    .replace(/^\s*(?:import|export)\s+type\s[^;]*;/gm, '');
  // Follow both CJS requires and ESM relative imports (converted modules use
  // `import … from './htmlText.ts'`).
  const specs = [
    ...source.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g),
    ...source.matchAll(/\bfrom\s*['"](\.[^'"]+)['"]/g),
    ...source.matchAll(/\bimport\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g),
  ];
  for (const m of specs) {
    const next = resolveLocal(rel, m[1]);
    if (!next) {
      expect(false, [`the import ${JSON.stringify(m[1])} in ${rel} resolves`, 'nothing on disk answers to it'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      continue;
    }
    closureOf(next, seen);
  }
  return seen;
}

describe('unpacked-parser — what the dev server loads is on disk', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const patterns: string[] = pkg.build?.asarUnpack || [];
  const files = [...closureOf(ENTRY)];

  test('the parser and everything it pulls in is unpacked', () => {
    expect(/astroParser\$\{MODULE_EXT\}/.test(fs.readFileSync(path.join(ROOT, 'electron-main', 'preview', 'dev.ts'), 'utf8')), 'the parser is what the generated config requires').toBe(true);
    expect(files.length > 1, ['and it pulls in more than itself', files.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    for (const rel of files.map(emitted)) {
      expect(patterns.some((p) => covers(p, rel)), [`${rel} is unpacked, so plain Node can read it`, `no asarUnpack pattern covers it — ${patterns.join(' , ')}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('the unpacked copy loads on its own', { timeout: 15000 }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-unpacked-'));
    try {
      // Compiled the way tsc emits them (CommonJS, `.ts` specifiers rewritten
      // to `.js`), without waiting on a real dist/ build.
      const unpacked = files.filter((rel) => patterns.some((p) => covers(p, emitted(rel))));
      for (const rel of unpacked) {
        const to = path.join(dir, emitted(rel));
        fs.mkdirSync(path.dirname(to), { recursive: true });
        const { outputText } = ts.transpileModule(fs.readFileSync(path.join(ROOT, rel), 'utf8'), {
          compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022,
            esModuleInterop: true,
            rewriteRelativeImportExtensions: true,
          },
          fileName: rel,
        });
        fs.writeFileSync(to, outputText);
      }
      let error = '';
      try {
        execFileSync(process.execPath, ['-e', `require(${JSON.stringify(path.join(dir, emitted(ENTRY)))})`], {
          stdio: ['ignore', 'ignore', 'pipe'],
          encoding: 'utf8',
        });
      } catch (err: unknown) {
        if (typeof err !== 'object') throw err;
        if (err === null) throw err;
        const e = err as { stderr?: string; message?: string };
        error = String(e.stderr || e.message || '').split('\n').find((l) => /Error/.test(l)) || 'it threw';
      }
      expect(!error, ['the unpacked copy loads on its own', error].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
