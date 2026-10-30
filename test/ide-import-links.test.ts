// @vitest-environment node
// Cmd+click an import in the IDE (#591 follow-up): find import specifiers,
// then the candidate files a specifier could mean. Pure — no Monaco, no I/O.

import { describe, test, expect } from 'vitest';
import { findImportSpecifiers, importCandidates } from '../src/ide/importLinks.ts';

const specs = (src: string) =>
  findImportSpecifiers(src).map((s) => ({ ...s, text: src.slice(s.start, s.end) }));

describe('findImportSpecifiers', () => {
  test('finds relative and root-relative specifiers in every import form', () => {
    const src = [
      "import Hero from '../components/Hero.astro';",
      'import { a, b } from "./lib/util";',
      "import './styles/global.css';",
      "export * from './reexport';",
      "const Lazy = await import('./lazy.ts');",
      "import Layout from '/src/layouts/Base.astro';",
    ].join('\n');
    expect(specs(src).map((s) => s.text)).toEqual([
      '../components/Hero.astro',
      './lib/util',
      './styles/global.css',
      './reexport',
      './lazy.ts',
      '/src/layouts/Base.astro',
    ]);
  });

  test('offsets cover exactly the specifier, inside the quotes', () => {
    const src = "import X from './x';";
    const [s] = findImportSpecifiers(src);
    expect(s).toEqual({ specifier: './x', start: 15, end: 18 });
  });

  test('skips bare packages and aliases it cannot resolve', () => {
    const src = [
      "import { defineConfig } from 'astro/config';",
      "import React from 'react';",
      "import Btn from '@/components/Btn.astro';",
      "import x from 'https://cdn.example.com/x.js';",
    ].join('\n');
    expect(specs(src)).toEqual([]);
  });
});

describe('importCandidates', () => {
  const FROM = '/proj/src/pages/index.astro';
  const ROOT = '/proj';

  test('an explicit extension resolves to that file', () => {
    expect(importCandidates(FROM, '../components/Hero.astro', ROOT)).toEqual([
      '/proj/src/components/Hero.astro',
    ]);
  });

  test('a .js specifier may name a .ts source (TS ESM convention)', () => {
    expect(importCandidates(FROM, './util.js', ROOT)).toEqual([
      '/proj/src/pages/util.js',
      '/proj/src/pages/util.ts',
      '/proj/src/pages/util.tsx',
    ]);
  });

  test('an extensionless specifier tries known extensions, then index files', () => {
    const c = importCandidates(FROM, '../lib/util', ROOT);
    expect(c[0]).toBe('/proj/src/lib/util.ts');
    expect(c).toContain('/proj/src/lib/util.astro');
    expect(c).toContain('/proj/src/lib/util/index.ts');
    expect(c.every((p) => p.startsWith('/proj/src/lib/util'))).toBe(true);
  });

  test('a root-relative specifier resolves from the project root', () => {
    expect(importCandidates(FROM, '/src/layouts/Base.astro', ROOT)).toEqual([
      '/proj/src/layouts/Base.astro',
    ]);
  });

  test('normalises . and .. segments', () => {
    expect(importCandidates('/proj/src/a/b/c.ts', '../../x/./y.ts', ROOT)).toEqual([
      '/proj/src/x/y.ts',
    ]);
  });
});
