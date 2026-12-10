// @vitest-environment node
// Code dock binding: isEditableInDock format guard + parseLocalImports.

import { describe, expect, test } from 'vitest';
import { isEditableInDock, parseLocalImports } from '../../electron-renderer/features/code/codeDockBinding';

describe('isEditableInDock', () => {
  test('returns false for md', () => {
    expect(isEditableInDock('md')).toBe(false);
  });

  test('returns false for mdx', () => {
    expect(isEditableInDock('mdx')).toBe(false);
  });

  test('returns true for undefined (no format set)', () => {
    expect(isEditableInDock(undefined)).toBe(true);
  });

  test('returns true for astro', () => {
    expect(isEditableInDock('astro')).toBe(true);
  });

  test('returns true for html', () => {
    expect(isEditableInDock('html')).toBe(true);
  });

  test('returns true for any other format string', () => {
    expect(isEditableInDock('tsx')).toBe(true);
    expect(isEditableInDock('ts')).toBe(true);
    expect(isEditableInDock('css')).toBe(true);
  });
});

describe('parseLocalImports', () => {
  test('returns empty array for empty source', () => {
    expect(parseLocalImports('')).toEqual([]);
  });

  test('returns empty array when no imports', () => {
    expect(parseLocalImports('const x = 1;\nconsole.log(x);\n')).toEqual([]);
  });

  test('extracts a ./ relative import', () => {
    const source = `import Button from './Button.astro';`;
    const result = parseLocalImports(source);
    expect(result).toHaveLength(1);
    expect(result[0].path).toBe('./Button.astro');
  });

  test('extracts a ../ parent-relative import', () => {
    const source = `import { LINKS } from '../consts.ts';`;
    const result = parseLocalImports(source);
    expect(result).toHaveLength(1);
    expect(result[0].path).toBe('../consts.ts');
  });

  test('character range covers the quoted string in the source', () => {
    const source = `import Button from './Button.astro';`;
    // './Button.astro' starts at index 19 (after "import Button from ")
    const result = parseLocalImports(source);
    expect(result).toHaveLength(1);
    expect(source.slice(result[0].from, result[0].to)).toBe(`'./Button.astro'`);
  });

  test('character range is correct for double-quoted import', () => {
    const source = `import styles from "../styles/global.css";`;
    const result = parseLocalImports(source);
    expect(result).toHaveLength(1);
    expect(source.slice(result[0].from, result[0].to)).toBe(`"../styles/global.css"`);
  });

  test('excludes bare npm specifiers', () => {
    const source = `import React from 'react';\nimport { useState } from 'react';\nimport type { FC } from 'astro';`;
    expect(parseLocalImports(source)).toHaveLength(0);
  });

  test('handles side-effect imports (no specifier, just path)', () => {
    const source = `import './styles.css';`;
    const result = parseLocalImports(source);
    expect(result).toHaveLength(1);
    expect(result[0].path).toBe('./styles.css');
    expect(source.slice(result[0].from, result[0].to)).toBe(`'./styles.css'`);
  });

  test('extracts multiple local imports from a real-world Astro frontmatter', () => {
    const source = [
      '---',
      `import Layout from '../layouts/Base.astro';`,
      `import Button from './Button.astro';`,
      `import 'react';`,           // bare — should be excluded
      `import './global.css';`,    // side-effect — included
      '---',
      '<Layout />',
    ].join('\n');

    const result = parseLocalImports(source);
    expect(result).toHaveLength(3);
    expect(result.map((r) => r.path)).toEqual([
      '../layouts/Base.astro',
      './Button.astro',
      './global.css',
    ]);
  });

  test('from/to are consistent with path length and quote character', () => {
    const source = `import Foo from './foo.ts';\nimport Bar from "./bar.ts";`;
    const result = parseLocalImports(source);
    expect(result).toHaveLength(2);
    for (const r of result) {
      // quoted string = quote + path + quote
      expect(r.to - r.from).toBe(r.path.length + 2);
    }
  });

  test('source without a frontmatter fence is parsed the same as any source', () => {
    // parseLocalImports makes no assumptions about ---, it just scans for imports
    const source = `import Comp from './Comp.astro';`;
    const result = parseLocalImports(source);
    expect(result).toHaveLength(1);
    expect(result[0].path).toBe('./Comp.astro');
  });
});
