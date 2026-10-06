// @vitest-environment node
// Code dock binding: isEditableInDock format guard.

import { describe, expect, test } from 'vitest';
import { isEditableInDock } from '../../src/code-dock/codeDockBinding';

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
