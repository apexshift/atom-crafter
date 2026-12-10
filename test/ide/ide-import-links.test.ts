// @vitest-environment node
// Cmd+click an import in the IDE (#591 follow-up): find import specifiers,
// then the candidate files a specifier could mean. Pure — no Monaco, no I/O.

import { describe, test, expect } from 'vitest';
import { findImportSpecifiers, importCandidates, parseTsconfigAliases } from '../../electron-renderer/features/ide/importLinks.ts';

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

describe('tsconfig path aliases', () => {
  const TSCONFIG = `{
    // Astro starter
    "$schema": "https://json.schemastore.org/tsconfig", /* block */
    "extends": "astro/tsconfigs/strict",
    "compilerOptions": {
      "baseUrl": ".",
      "paths": {
        "@/*": ["src/*"],
        "@components/*": ["src/components/*", "electron-renderer/primitives/ui/*"],
        "@config": ["src/config.ts"],
      },
    },
  }`;

  test('reads paths from JSONC, keeping // inside strings intact', () => {
    expect(parseTsconfigAliases(TSCONFIG)).toEqual({
      baseDir: '',
      paths: {
        '@/*': ['src/*'],
        '@components/*': ['src/components/*', 'electron-renderer/primitives/ui/*'],
        '@config': ['src/config.ts'],
      },
    });
  });

  test('baseUrl sets the directory targets resolve from', () => {
    const a = parseTsconfigAliases('{"compilerOptions":{"baseUrl":"./src","paths":{"~/*":["*"]}}}');
    expect(a).toEqual({ baseDir: 'src', paths: { '~/*': ['*'] } });
  });

  test('no paths, or unreadable JSON, means no aliases', () => {
    expect(parseTsconfigAliases('{"compilerOptions":{}}')).toBeNull();
    expect(parseTsconfigAliases('{ not json')).toBeNull();
  });

  const ALIASES = parseTsconfigAliases(TSCONFIG);

  test('alias imports are linked; bare packages still are not', () => {
    const src = [
      "import Btn from '@/components/Btn.astro';",
      "import Card from '@components/Card';",
      "import config from '@config';",
      "import React from 'react';",
    ].join('\n');
    expect(findImportSpecifiers(src, ALIASES).map((s) => s.specifier)).toEqual([
      '@/components/Btn.astro',
      '@components/Card',
      '@config',
    ]);
    expect(findImportSpecifiers(src)).toEqual([]);
  });

  test('alias candidates substitute the wildcard into each target, in order', () => {
    const FROM = '/proj/src/pages/index.astro';
    expect(importCandidates(FROM, '@/components/Btn.astro', '/proj', ALIASES)).toEqual([
      '/proj/src/components/Btn.astro',
    ]);
    const card = importCandidates(FROM, '@components/Card', '/proj', ALIASES);
    expect(card[0]).toBe('/proj/src/components/Card.ts');
    expect(card).toContain('/proj/src/components/Card.astro');
    expect(card).toContain('/proj/electron-renderer/primitives/ui/Card.astro');
    expect(card.indexOf('/proj/src/components/Card.astro')).toBeLessThan(card.indexOf('/proj/electron-renderer/primitives/ui/Card.astro'));
    expect(importCandidates(FROM, '@config', '/proj', ALIASES)).toEqual(['/proj/src/config.ts']);
  });

  test('the longest matching pattern prefix wins, as in TypeScript', () => {
    const aliases = { baseDir: '', paths: { '@/*': ['src/*'], '@/components/*': ['lib/components/*'] } };
    expect(importCandidates('/proj/src/a.ts', '@/components/Btn.astro', '/proj', aliases)).toEqual([
      '/proj/lib/components/Btn.astro',
    ]);
  });
});

describe('CSS and CommonJS imports', () => {
  test('CSS @import (quoted or url()) and Sass @use / @forward are found', () => {
    const src = [
      '@import "./reset.css";',
      "@import 'theme.css';",
      '@import url("../fonts/fonts.css");',
      '@import url(./plain.css);',
      "@use 'partials/buttons';",
      "@forward './tokens';",
    ].join('\n');
    expect(findImportSpecifiers(src).map((s) => s.specifier)).toEqual([
      './reset.css',
      'theme.css',
      '../fonts/fonts.css',
      './plain.css',
      'partials/buttons',
      './tokens',
    ]);
  });

  test('CSS packages and remote URLs are not linked', () => {
    const src = [
      '@import "tailwindcss";',
      '@import url("https://fonts.googleapis.com/css2?family=Inter");',
      "@use 'sass:math';",
    ].join('\n');
    expect(findImportSpecifiers(src)).toEqual([]);
  });

  test('CSS aliases are linked when declared', () => {
    const aliases = { baseDir: '', paths: { '@/*': ['src/*'] } };
    expect(findImportSpecifiers("@import '@/styles/base.css';", aliases).map((s) => s.specifier)).toEqual([
      '@/styles/base.css',
    ]);
  });

  test('offsets cover the specifier inside url() too', () => {
    const src = '@import url("./x.css");';
    expect(findImportSpecifiers(src)).toEqual([{ specifier: './x.css', start: 13, end: 20 }]);
  });

  test('a CSS name without ./ resolves next to the importing file', () => {
    expect(importCandidates('/proj/src/styles/global.css', 'theme.css', '/proj')).toEqual([
      '/proj/src/styles/theme.css',
    ]);
  });

  test('an extensionless Sass import also tries the _partial', () => {
    const c = importCandidates('/proj/src/styles/main.scss', 'partials/buttons', '/proj');
    expect(c).toContain('/proj/src/styles/partials/buttons.scss');
    expect(c).toContain('/proj/src/styles/partials/_buttons.scss');
  });

  test('CommonJS require() is found', () => {
    const src = "const util = require('./util.cjs');\nconst fs = require('node:fs');";
    expect(findImportSpecifiers(src).map((s) => s.specifier)).toEqual(['./util.cjs']);
  });
});
