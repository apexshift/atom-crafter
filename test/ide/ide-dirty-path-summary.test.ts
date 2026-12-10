// @vitest-environment node
// Apply-on-exit dialog path list (#595): cap at 8, then "+N more".

import { describe, test, expect } from 'vitest';
import { dirtyLeaveBody } from '../../electron-renderer/features/ide/dirtyPathSummary.ts';

const paths = (n: number) => Array.from({ length: n }, (_, i) => `src/f${i}.ts`);

describe('dirtyLeaveBody', () => {
  test('lists a single path', () => {
    expect(dirtyLeaveBody(['src/a.astro'])).toBe('1 file has unsaved edits:\n• src/a.astro');
  });

  test('lists every path when at the cap', () => {
    const lines = dirtyLeaveBody(paths(8)).split('\n');
    expect(lines[0]).toBe('8 files have unsaved edits:');
    expect(lines.slice(1)).toEqual(paths(8).map((p) => `• ${p}`));
  });

  test('caps at 8 and counts the rest', () => {
    const lines = dirtyLeaveBody(paths(11)).split('\n');
    expect(lines[0]).toBe('11 files have unsaved edits:');
    expect(lines.slice(1, 9)).toEqual(paths(8).map((p) => `• ${p}`));
    expect(lines[9]).toBe('+3 more');
    expect(lines).toHaveLength(10);
  });
});
