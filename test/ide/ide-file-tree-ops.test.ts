// @vitest-environment node
// IDE File tree path helpers (#594).

import { describe, test, expect } from 'vitest';
import {
  sanitizeEntryName,
  joinRel,
  renameRel,
  isPathOrUnder,
  retargetUnder,
} from '../../electron-renderer/features/ide/fileTreeOps.ts';

describe('fileTreeOps', () => {
  test('sanitizeEntryName strips separators and rejects empty / dot segments', () => {
    expect(sanitizeEntryName('  hello.ts ')).toBe('hello.ts');
    expect(sanitizeEntryName('a/b')).toBe('ab');
    expect(sanitizeEntryName('')).toBeNull();
    expect(sanitizeEntryName('.')).toBeNull();
    expect(sanitizeEntryName('..')).toBeNull();
    expect(sanitizeEntryName('   ')).toBeNull();
  });

  test('joinRel and renameRel build relative paths', () => {
    expect(joinRel('', 'a.ts')).toBe('a.ts');
    expect(joinRel('src/pages', 'index.astro')).toBe('src/pages/index.astro');
    expect(renameRel('src/pages/index.astro', 'about.astro')).toBe(
      'src/pages/about.astro',
    );
    expect(renameRel('index.astro', 'home.astro')).toBe('home.astro');
  });

  test('isPathOrUnder and retargetUnder cover exact and nested paths', () => {
    expect(isPathOrUnder('/proj/src/a.ts', '/proj/src/a.ts')).toBe(true);
    expect(isPathOrUnder('/proj/src/a.ts', '/proj/src')).toBe(true);
    expect(isPathOrUnder('/proj/srcx/a.ts', '/proj/src')).toBe(false);
    expect(retargetUnder('/proj/src/a.ts', '/proj/src', '/proj/app')).toBe(
      '/proj/app/a.ts',
    );
    expect(retargetUnder('/proj/src', '/proj/src', '/proj/app')).toBe('/proj/app');
    expect(retargetUnder('/proj/other.ts', '/proj/src', '/proj/app')).toBeNull();
  });
});
